-- Sincronización individual y masiva comparten una transacción por alumno.
begin;

create function public.importar_kardex_ges_v1(p_alumno uuid,p_filas jsonb) returns integer
language plpgsql security definer set search_path=pg_catalog,public as $$
declare total integer;
begin
  perform public._regularizacion_autorizar_v1();
  if p_alumno is null or jsonb_typeof(p_filas) is distinct from 'array'
    or jsonb_array_length(p_filas) not between 1 and 2000 then
    raise exception 'La importación de este alumno está vacía o supera 2000 registros.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_alumno::text,5112026));
  perform id from public.alumnos where id=p_alumno for update;
  if not found then raise exception 'El alumno ya no está disponible.'; end if;
  if exists (
    select 1 from jsonb_populate_recordset(null::public.inscripciones_academicas,p_filas) f
    where f.alumno_id is distinct from p_alumno or f.asignatura_id is null
      or not exists (select 1 from public.ciclos_escolares c where c.id=f.ciclo_id)
      or exists (select 1 from unnest(array[f.parcial_1,f.parcial_2,f.parcial_3,f.promedio_calculado,f.calificacion_final]) n
        where n<>-555 and not n between 0 and 10)
  ) then raise exception 'El kardex contiene un ciclo sin identificar o datos inválidos. Se conservó el historial existente.'; end if;

  -- Reemplaza solo registros de GES que tengan una contraparte en esta consulta. Las
  -- capturas locales (incluidas las correcciones auditadas) y sus orígenes quedan intactos.
  delete from public.inscripciones_academicas i
  where i.alumno_id=p_alumno and i.ciclo_legado is not null and i.inscripcion_origen_id is null
    and not exists (select 1 from public.inscripciones_academicas h where h.inscripcion_origen_id=i.id)
    and not exists (select 1 from public.inscripciones_academicas o
      join public.inscripciones_academicas h on h.inscripcion_origen_id=o.id
      where o.alumno_id=i.alumno_id and o.asignatura_id=i.asignatura_id and o.ciclo_id=i.ciclo_id)
    and not exists (select 1 from public.operaciones_academicas_auditoria h
      where h.entidad_id=i.id and h.operacion='GUARDAR_CALIFICACION')
    and exists (
      select 1 from jsonb_populate_recordset(null::public.inscripciones_academicas,p_filas) f
      where f.asignatura_id=i.asignatura_id and f.ciclo_id=i.ciclo_id
        and public._calificacion_tipo_v1(f.tipo_evaluacion)=public._calificacion_tipo_v1(i.tipo_evaluacion)
    );

  insert into public.inscripciones_academicas(alumno_id,ciclo_id,ciclo_legado,asignatura_id,
    parcial_1,parcial_2,parcial_3,promedio_calculado,calificacion_final,tipo_evaluacion,estatus,observaciones)
  select distinct p_alumno,f.ciclo_id,f.ciclo_legado,f.asignatura_id,
    f.parcial_1,f.parcial_2,f.parcial_3,f.promedio_calculado,f.calificacion_final,
    coalesce(f.tipo_evaluacion,'ORDINARIO'),f.estatus,f.observaciones
  from jsonb_populate_recordset(null::public.inscripciones_academicas,p_filas) f
  where not exists (
    select 1 from public.inscripciones_academicas i
    where i.alumno_id=p_alumno and i.asignatura_id=f.asignatura_id and i.ciclo_id=f.ciclo_id and (
      public._calificacion_tipo_v1(i.tipo_evaluacion)=public._calificacion_tipo_v1(f.tipo_evaluacion)
      or (i.inscripcion_origen_id is not null and
        public._calificacion_es_extra_v1(i.tipo_evaluacion)=public._calificacion_es_extra_v1(f.tipo_evaluacion))
    )
  ) and not exists (
    select 1 from public.inscripciones_academicas o
    join public.inscripciones_academicas h on h.inscripcion_origen_id=o.id
    where o.alumno_id=p_alumno and o.asignatura_id=f.asignatura_id and o.ciclo_id=f.ciclo_id
  );
  get diagnostics total=row_count;
  -- La importación respeta los roles que ya podían añadir programas al alumno.
  if public.get_my_rol() in ('ADMINISTRADOR','COORDINADOR CONTROL ESCOLAR') then
    with planes as (
      select distinct a.plan_id from jsonb_populate_recordset(null::public.inscripciones_academicas,p_filas) f
      join public.asignaturas a on a.id=f.asignatura_id where a.plan_id is not null
    )
    insert into public.alumno_programas(alumno_id,plan_id,estatus,fecha_inscripcion,es_vigente)
    select p_alumno,p.plan_id,coalesce(nullif(al.estatus,''),'CURSANDO'),current_date,
      (select count(*)=1 from planes) and not exists (select 1 from public.alumno_programas ap where ap.alumno_id=p_alumno)
    from planes p join public.alumnos al on al.id=p_alumno
    on conflict (alumno_id,plan_id) do nothing;
  end if;
  update public.alumnos set kardex_sincronizado=true,kardex_sincronizado_at=now() where id=p_alumno;
  insert into public.operaciones_academicas_auditoria(actor,operacion,entidad_id,despues)
  values (auth.uid(),'IMPORTAR_KARDEX_GES',p_alumno,jsonb_build_object('recibidos',jsonb_array_length(p_filas),'importados',total));
  return total;
end $$;

revoke all on function public.importar_kardex_ges_v1(uuid,jsonb) from public,anon;
grant execute on function public.importar_kardex_ges_v1(uuid,jsonb) to authenticated;

commit;
