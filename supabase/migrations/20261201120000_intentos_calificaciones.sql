-- Preparado para revisión. No altera las calificaciones existentes.
begin;

alter table public.inscripciones_academicas
  add column inscripcion_origen_id uuid references public.inscripciones_academicas(id) on delete no action,
  add column grupo_recursamiento_id uuid,
  add constraint inscripciones_recursamiento_alumno_grupo_fk
    foreign key (alumno_id,grupo_recursamiento_id,asignatura_id)
    references public.alumnos_grupos(alumno_id,grupo_id,asignatura_id),
  add constraint inscripciones_intento_identidad check (
    (inscripcion_origen_id is null and grupo_recursamiento_id is null)
    or (inscripcion_origen_id is not null and inscripcion_origen_id<>id and
        ((tipo_evaluacion in ('EXTRAORDINARIO_1','EXTRAORDINARIO_2') and grupo_recursamiento_id is null and calificacion_final is not null)
         or (tipo_evaluacion='RECURSAMIENTO' and grupo_recursamiento_id is not null))
        and tipo_evaluacion is not null)
  );

create unique index inscripciones_intento_origen_tipo
  on public.inscripciones_academicas(inscripcion_origen_id,tipo_evaluacion)
  where inscripcion_origen_id is not null;

create function public._calificacion_tipo_v1(p_tipo text) returns text
language sql immutable set search_path=pg_catalog as $$
  select upper(regexp_replace(btrim(coalesce(nullif(btrim(p_tipo),''),'ORDINARIO')),'[_[:space:]-]+',' ','g'))
$$;

create function public._calificacion_es_extra_v1(p_tipo text) returns boolean
language sql immutable set search_path=pg_catalog,public as $$
  select public._calificacion_tipo_v1(p_tipo) ~ '\mEXTRAORDINARIO\M'
$$;

create function public._regularizacion_autorizar_v1() returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if not public.academico_usuario_activo_v1() or coalesce(public.get_my_rol(),'') not in
    ('ADMINISTRADOR','COORDINADOR CONTROL ESCOLAR','COORDINADOR ACADEMICO') then
    raise exception 'Se requiere acceso de Coordinación o Administración para esta operación.' using errcode='42501';
  end if;
end $$;

create function public._regularizacion_estado_v1(p_origen uuid) returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare
  origen public.inscripciones_academicas%rowtype;
  minima numeric;
  primera numeric;
  segunda numeric;
  recursamiento boolean;
  bloqueo text;
  historicos integer;
  compatibles integer;
  legados_primero numeric[];
  legados_segundo numeric[];
  legados_sin_numero numeric[];
begin
  select * into origen from public.inscripciones_academicas i where i.id=p_origen;
  if not found or public._calificacion_tipo_v1(origen.tipo_evaluacion)<>'ORDINARIO' then
    raise exception 'La inscripción ordinaria ya no está disponible.';
  end if;
  select coalesce(c.calificacion_minima_aprobatoria,6) into minima
  from public.asignaturas a join public.planes_estudio p on p.id=a.plan_id
  join public.carreras c on c.id=p.carrera_id where a.id=origen.asignatura_id;
  if minima is null or minima not between 1 and 10 then
    raise exception 'Revisa la calificación mínima de la carrera.';
  end if;

  select max(i.calificacion_final) filter (where i.tipo_evaluacion='EXTRAORDINARIO_1'),
    max(i.calificacion_final) filter (where i.tipo_evaluacion='EXTRAORDINARIO_2'),
    coalesce(bool_or(i.tipo_evaluacion='RECURSAMIENTO'),false)
  into primera,segunda,recursamiento
  from public.inscripciones_academicas i where i.inscripcion_origen_id=p_origen;

  -- Reconoce intentos del mismo ciclo cuando la procedencia y la posición son inequívocas.
  with legados as (
    select public._calificacion_tipo_v1(i.tipo_evaluacion) tipo,i.calificacion_final,
      i.ciclo_id=origen.ciclo_id and public._calificacion_es_extra_v1(i.tipo_evaluacion)
        and not (public._calificacion_tipo_v1(i.tipo_evaluacion) ~ '\m1(ER|RO|O)?\M'
          and public._calificacion_tipo_v1(i.tipo_evaluacion) ~ '\m2(DO|O)?\M')
        and (i.calificacion_final=-555 or i.calificacion_final between 0 and 10) compatible
    from public.inscripciones_academicas i
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id and i.inscripcion_origen_id is null
      and (public._calificacion_es_extra_v1(i.tipo_evaluacion) or public._calificacion_tipo_v1(i.tipo_evaluacion) ~ '\mRECURSAMIENTO\M')
  )
  select count(*),count(*) filter(where compatible),
    coalesce(array_agg(calificacion_final) filter(where compatible and tipo ~ '\m1(ER|RO|O)?\M'),array[]::numeric[]),
    coalesce(array_agg(calificacion_final) filter(where compatible and tipo ~ '\m2(DO|O)?\M'),array[]::numeric[]),
    coalesce(array_agg(calificacion_final) filter(where compatible and tipo !~ '\m[12](ER|RO|DO|O)?\M'),array[]::numeric[])
  into historicos,compatibles,legados_primero,legados_segundo,legados_sin_numero from legados;

  if historicos<>compatibles or cardinality(legados_primero)>1 or cardinality(legados_segundo)>1
    or cardinality(legados_sin_numero)>1
    or (primera is not null and legados_primero[1] is not null)
    or (segunda is not null and legados_segundo[1] is not null) then
    bloqueo:='Hay intentos históricos sin correspondencia inequívoca. Control Escolar debe revisar el historial.';
  else
    primera:=coalesce(primera,legados_primero[1]);
    segunda:=coalesce(segunda,legados_segundo[1]);
    if legados_sin_numero[1] is not null then
      if primera is null then primera:=legados_sin_numero[1];
      elsif segunda is null then segunda:=legados_sin_numero[1];
      else bloqueo:='Hay más de dos extraordinarios registrados. Control Escolar debe revisar el historial.';
      end if;
    end if;
    if segunda is not null and primera is null then
      bloqueo:='Falta identificar el primer extraordinario. Control Escolar debe revisar el historial.';
    end if;
  end if;

  if exists (select 1 from public.inscripciones_academicas i
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id
      and i.calificacion_final between minima and 10) then
    bloqueo:='La materia ya está acreditada.';
  elsif exists (select 1 from public.inscripciones_academicas i
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id
      and i.inscripcion_origen_id is not null and i.inscripcion_origen_id<>p_origen
      and i.tipo_evaluacion='RECURSAMIENTO' and i.calificacion_final is null) then
    bloqueo:='Ya hay un recursamiento pendiente para esta materia.';
  elsif exists (select 1 from public.inscripciones_academicas i
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id and i.ciclo_id=origen.ciclo_id
      and i.id<>origen.id and public._calificacion_tipo_v1(i.tipo_evaluacion)='ORDINARIO') then
    bloqueo:='Hay inscripciones ordinarias duplicadas. Control Escolar debe revisar el historial.';
  end if;

  return jsonb_build_object(
    'minima',minima,'primera',primera,'segunda',segunda,'tiene_recursamiento',recursamiento,'bloqueo',bloqueo,
    'siguiente_extraordinario',case when bloqueo is not null or recursamiento or origen.calificacion_final is null or segunda is not null then null
      when primera=-555 or (primera>=0 and primera<minima) then 2
      when primera is null and (origen.calificacion_final=-555 or (origen.calificacion_final=5 and 5<minima)) then 1 end,
    'permite_recursamiento',coalesce(bloqueo is null and not recursamiento and origen.calificacion_final is not null and (
      origen.calificacion_final=-555 or primera=-555 or segunda=-555
      or (primera>=0 and primera<minima and segunda>=0 and segunda<minima)
    ),false)
  );
end $$;

-- La pantalla de regularización no requiere una inscripción en un grupo del ciclo de origen.
create function public.calificaciones_regularizacion_v1(p_alumno uuid,p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  perform public._regularizacion_autorizar_v1();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',i.id,'asignatura',a.nombre,'clave',a.clave_legado,'plan',p.nombre,'clave_plan',p.clave_legado,
      'final_ordinaria',i.calificacion_final,'revision',i.updated_at,
      'estado',public._regularizacion_estado_v1(i.id),
      'recursamiento',(select jsonb_build_object('ciclo',c.nombre,'grupo',g.codigo_grupo,'nota',r.calificacion_final)
        from public.inscripciones_academicas r join public.ciclos_escolares c on c.id=r.ciclo_id
        join public.grupos g on g.id=r.grupo_recursamiento_id
        where r.inscripcion_origen_id=i.id and r.tipo_evaluacion='RECURSAMIENTO')
    ) order by p.nombre,a.nombre,i.id)
    from public.inscripciones_academicas i join public.asignaturas a on a.id=i.asignatura_id
    join public.planes_estudio p on p.id=a.plan_id
    where i.alumno_id=p_alumno and i.ciclo_id=p_ciclo and public._calificacion_tipo_v1(i.tipo_evaluacion)='ORDINARIO'
  ),'[]'::jsonb);
end $$;

create function public._grupos_recursamiento_v1(p_origen uuid)
returns table (id uuid,ciclo_id uuid,ciclo text,tipo_periodo text,grupo text,turno text)
language sql stable security invoker set search_path=pg_catalog,public as $$
  select g.id,g.ciclo_id,c.nombre,c.tipo_periodo,g.codigo_grupo::text,g.turno::text
  from public.inscripciones_academicas i
  join public.asignaturas a on a.id=i.asignatura_id
  join public.grupos g on g.plan_id=a.plan_id
  join public.ciclos_escolares c on c.id=g.ciclo_id
  join public.ciclos_escolares origen on origen.id=i.ciclo_id
  where i.id=p_origen and g.ciclo_id<>i.ciclo_id and lower(g.estatus)='activo'
    and (c.fecha_inicio is null or origen.fecha_inicio is null or c.fecha_inicio>origen.fecha_inicio)
    and exists (select 1 from public.alumno_programas ap where ap.alumno_id=i.alumno_id and ap.plan_id=a.plan_id)
    and exists (select 1 from public.docentes_grupos_asignaturas d where d.grupo_id=g.id and d.asignatura_id=a.id)
    and not exists (select 1 from public.inscripciones_academicas x
      where x.alumno_id=i.alumno_id and x.asignatura_id=i.asignatura_id and x.ciclo_id=g.ciclo_id
        and not public._calificacion_es_extra_v1(x.tipo_evaluacion))
    and (not g.es_multigrado or exists (
      select 1 from public.alumnos al join public.alumno_programas ap
        on ap.alumno_id=al.id and ap.plan_id=g.plan_id and ap.es_vigente
      where al.id=i.alumno_id and upper(al.estatus)='ACTIVO' and upper(btrim(al.turno))=upper(g.turno)
        and substring(btrim(al.grado_actual) from '^[0-9]+')::integer between g.grado_inicio and g.grado_fin))
  order by c.fecha_inicio desc nulls last,c.nombre desc,g.codigo_grupo,g.id
$$;

create function public.calificaciones_grupos_recursamiento_v1(p_origen uuid)
returns table (id uuid,ciclo_id uuid,ciclo text,tipo_periodo text,grupo text,turno text)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  perform public._regularizacion_autorizar_v1();
  if not (public._regularizacion_estado_v1(p_origen)->>'permite_recursamiento')::boolean then
    raise exception 'La materia todavía no reúne las condiciones para recursar.';
  end if;
  return query select * from public._grupos_recursamiento_v1(p_origen);
end $$;

create function public.calificaciones_guardar_intento_v1(
  p_origen uuid,p_revision timestamptz,p_tipo text,p_numero integer default null,
  p_nota numeric default null,p_grupo uuid default null
) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  origen public.inscripciones_academicas%rowtype;
  guardada public.inscripciones_academicas%rowtype;
  estado jsonb;
  ciclo_destino uuid;
  alumno uuid;
begin
  perform public._regularizacion_autorizar_v1();
  select i.alumno_id into alumno from public.inscripciones_academicas i where i.id=p_origen;
  if not found then raise exception 'La inscripción ordinaria ya no está disponible.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(alumno::text,5112026));
  select * into origen from public.inscripciones_academicas i where i.id=p_origen for update;
  if not found or origen.updated_at is distinct from p_revision then
    raise exception 'La calificación ordinaria cambió. Actualiza los intentos antes de continuar.' using errcode='40001';
  end if;
  estado:=public._regularizacion_estado_v1(p_origen);

  if p_tipo='EXTRAORDINARIO' then
    if p_numero is null or p_numero not in (1,2) or p_numero is distinct from (estado->>'siguiente_extraordinario')::integer then
      raise exception 'El extraordinario elegido ya no está disponible. Actualiza los intentos.' using errcode='40001';
    end if;
    if p_grupo is not null or p_nota is null or (p_nota<>-555 and not p_nota between 0 and 10) then
      raise exception 'Registra una calificación entre 0 y 10 o NP.';
    end if;
    insert into public.inscripciones_academicas(alumno_id,asignatura_id,ciclo_id,inscripcion_origen_id,
      tipo_evaluacion,calificacion_final,bloqueo_final,estatus)
    values (origen.alumno_id,origen.asignatura_id,origen.ciclo_id,origen.id,
      'EXTRAORDINARIO_'||p_numero,p_nota,true,
      case when p_nota >= (estado->>'minima')::numeric then 'ACREDITADA' else 'REPROBADA' end)
    returning * into guardada;
  elsif p_tipo='RECURSAMIENTO' then
    if not (estado->>'permite_recursamiento')::boolean then
      raise exception 'La materia ya no cumple las condiciones para recursar. Actualiza los intentos.' using errcode='40001';
    end if;
    if p_grupo is null or p_numero is not null or p_nota is not null then raise exception 'Elige un grupo para recursar.'; end if;
    perform id from public.grupos where id=p_grupo for update;
    select g.ciclo_id into ciclo_destino from public._grupos_recursamiento_v1(p_origen) g where g.id=p_grupo;
    if ciclo_destino is null then raise exception 'El grupo ya no está disponible para esta materia.'; end if;
    perform d.id from public.docentes_grupos_asignaturas d where d.grupo_id=p_grupo and d.asignatura_id=origen.asignatura_id for share;
    if not found then raise exception 'La materia ya no está asignada en ese grupo.'; end if;
    insert into public.alumnos_grupos(alumno_id,grupo_id,asignatura_id)
    values (origen.alumno_id,p_grupo,origen.asignatura_id) on conflict (alumno_id,grupo_id,asignatura_id) do nothing;
    insert into public.inscripciones_academicas(alumno_id,asignatura_id,ciclo_id,inscripcion_origen_id,
      tipo_evaluacion,grupo_recursamiento_id,estatus)
    values (origen.alumno_id,origen.asignatura_id,ciclo_destino,origen.id,'RECURSAMIENTO',p_grupo,'CURSANDO')
    returning * into guardada;
  else
    raise exception 'El tipo de intento no es válido.';
  end if;

  insert into public.operaciones_academicas_auditoria(actor,operacion,entidad_id,antes,despues)
  values (auth.uid(),'REGISTRAR_'||p_tipo,guardada.id,null,to_jsonb(guardada));
  return guardada.id;
end $$;

-- Las altas con procedencia se hacen mediante las funciones que comprueban elegibilidad.
create function public._proteger_intentos_calificacion_v1() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if tg_op='INSERT' then
    if current_user in ('anon','authenticated') and (new.inscripcion_origen_id is not null or new.ciclo_legado is not null
      or public._calificacion_es_extra_v1(new.tipo_evaluacion)
      or public._calificacion_tipo_v1(new.tipo_evaluacion) ~ '\mRECURSAMIENTO\M') then
      raise exception 'Usa el guardado de Calificaciones o la importación de kardex actualizada.' using errcode='42501';
    end if;
    return new;
  end if;
  if tg_op='UPDATE' then
    if (old.inscripcion_origen_id is not null or new.inscripcion_origen_id is not null)
      and row(new.alumno_id,new.asignatura_id,new.ciclo_id,new.tipo_evaluacion,new.inscripcion_origen_id,new.grupo_recursamiento_id)
        is distinct from row(old.alumno_id,old.asignatura_id,old.ciclo_id,old.tipo_evaluacion,old.inscripcion_origen_id,old.grupo_recursamiento_id) then
      raise exception 'No se puede cambiar la identidad de un intento registrado.';
    end if;
    if current_user in ('anon','authenticated') and (
      old.inscripcion_origen_id is not null or public._calificacion_es_extra_v1(new.tipo_evaluacion)
      or public._calificacion_es_extra_v1(old.tipo_evaluacion)
      or public._calificacion_tipo_v1(new.tipo_evaluacion) ~ '\mRECURSAMIENTO\M'
      or public._calificacion_tipo_v1(old.tipo_evaluacion) ~ '\mRECURSAMIENTO\M'
    ) then raise exception 'Usa el guardado de Calificaciones para modificar el intento.' using errcode='42501'; end if;
    if (row(new.alumno_id,new.asignatura_id,new.ciclo_id,new.tipo_evaluacion,new.calificacion_final)
        is distinct from row(old.alumno_id,old.asignatura_id,old.ciclo_id,old.tipo_evaluacion,old.calificacion_final))
      and exists (select 1 from public.inscripciones_academicas i where i.inscripcion_origen_id=old.id) then
      raise exception 'La final ordinaria respalda un intento posterior. Requiere revisión de Control Escolar.';
    end if;
    return new;
  end if;
  if exists (select 1 from public.alumnos a where a.id=old.alumno_id) and
    (old.inscripcion_origen_id is not null or current_user in ('anon','authenticated')) then
    raise exception 'Los intentos registrados se conservan. Usa el flujo de importación actualizado.';
  end if;
  return old;
end $$;

create trigger proteger_intentos_calificacion_v1 before insert or update or delete on public.inscripciones_academicas
for each row execute function public._proteger_intentos_calificacion_v1();

revoke all on function public._regularizacion_autorizar_v1(),public._regularizacion_estado_v1(uuid),
  public._grupos_recursamiento_v1(uuid),public._proteger_intentos_calificacion_v1() from public,anon,authenticated;
-- El disparador de identidad también se ejecuta bajo el rol que intenta una escritura directa.
grant execute on function public._calificacion_tipo_v1(text),public._calificacion_es_extra_v1(text) to authenticated,service_role;
revoke all on function public._calificacion_tipo_v1(text),public._calificacion_es_extra_v1(text) from public,anon;
revoke all on function public.calificaciones_regularizacion_v1(uuid,uuid),
  public.calificaciones_grupos_recursamiento_v1(uuid),public.calificaciones_guardar_intento_v1(uuid,timestamptz,text,integer,numeric,uuid)
  from public,anon;
grant execute on function public.calificaciones_regularizacion_v1(uuid,uuid),
  public.calificaciones_grupos_recursamiento_v1(uuid),public.calificaciones_guardar_intento_v1(uuid,timestamptz,text,integer,numeric,uuid)
  to authenticated;

commit;
