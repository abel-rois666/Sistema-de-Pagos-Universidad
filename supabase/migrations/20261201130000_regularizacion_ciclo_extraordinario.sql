-- Sustituye la unicidad histórica de todo el kardex por la de las inscripciones de curso.
-- Los extraordinarios conservan su unicidad por inscripción de origen y número de intento.
begin;

do $preflight$
begin
  if to_regprocedure('public.calificaciones_guardar_intento_v1(uuid,timestamptz,text,integer,numeric,uuid)') is null
    or to_regclass('public.inscripciones_intento_origen_tipo') is null
    or position('i.id_observacion_certificacion is null' in coalesce(pg_get_functiondef(
      to_regprocedure('public._regularizacion_estado_v1(uuid)')), ''))=0 then
    raise exception 'Faltan las migraciones anteriores de extraordinarios, incluida 20261201125000.';
  end if;
end $preflight$;

-- Crear la protección de curso antes de retirar claves anteriores. Si hay duplicados
-- de curso en un entorno que no tenía la clave histórica, la migración se revierte.
create unique index inscripciones_academicas_curso_por_ciclo_key
  on public.inscripciones_academicas(alumno_id,asignatura_id,ciclo_id)
  where ciclo_id is not null and not public._calificacion_es_extra_v1(tipo_evaluacion);

do $claves$
declare
  clave record;
begin
  -- Detecta tanto la restricción observada como un índice independiente con las tres
  -- mismas columnas; por diseño no toca restricciones parciales, de identidad o ajenas.
  for clave in
    select idx.relname indice, restriccion.conname restriccion
    from pg_catalog.pg_index datos
    join pg_catalog.pg_class idx on idx.oid=datos.indexrelid
    left join pg_catalog.pg_constraint restriccion
      on restriccion.conindid=datos.indexrelid and restriccion.conrelid=datos.indrelid and restriccion.contype='u'
    where datos.indrelid='public.inscripciones_academicas'::regclass
      and datos.indisunique and not datos.indisprimary and datos.indnkeyatts=3
      and datos.indpred is null and datos.indexprs is null
      and (select array_agg(campo.attname::text order by campo.attname)
        from unnest(datos.indkey) with ordinality llaves(numero,posicion)
        join pg_catalog.pg_attribute campo on campo.attrelid=datos.indrelid and campo.attnum=llaves.numero
        where llaves.posicion<=datos.indnkeyatts)=array['alumno_id','asignatura_id','ciclo_id']::text[]
  loop
    if clave.restriccion is null then
      execute format('drop index public.%I restrict',clave.indice);
    else
      execute format('alter table public.inscripciones_academicas drop constraint %I restrict',clave.restriccion);
    end if;
  end loop;
end $claves$;

create function public.calificaciones_guardar_intento_v2(
  p_origen uuid,p_revision timestamptz,p_tipo text,p_numero integer,
  p_nota numeric,p_grupo uuid,p_ciclo_extraordinario uuid
) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  origen public.inscripciones_academicas%rowtype;
  guardada public.inscripciones_academicas%rowtype;
  estado jsonb;
  ciclo_destino uuid;
  inicio_ordinario date;
  termino_extraordinario date;
  inicio_primero date;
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
    if p_ciclo_extraordinario is null then
      raise exception 'Selecciona el ciclo escolar del extraordinario.';
    end if;
    select c.fecha_termino into termino_extraordinario from public.ciclos_escolares c
      where c.id=p_ciclo_extraordinario for share;
    if not found then raise exception 'El ciclo escolar del extraordinario ya no está disponible.'; end if;
    select c.fecha_inicio into inicio_ordinario from public.ciclos_escolares c where c.id=origen.ciclo_id for share;
    if termino_extraordinario<inicio_ordinario then
      raise exception 'El ciclo elegido terminó antes de que empezara el ciclo del ordinario.';
    end if;
    if p_numero=2 then
      select c.fecha_inicio into inicio_primero
      from public.inscripciones_academicas i join public.ciclos_escolares c on c.id=i.ciclo_id
      where i.inscripcion_origen_id=origen.id and i.tipo_evaluacion='EXTRAORDINARIO_1'
      for share of c;
      if termino_extraordinario<inicio_primero then
        raise exception 'El ciclo elegido terminó antes de que empezara el ciclo del primer extraordinario.';
      end if;
    end if;
    insert into public.inscripciones_academicas(alumno_id,asignatura_id,ciclo_id,inscripcion_origen_id,
      tipo_evaluacion,calificacion_final,bloqueo_final,estatus)
    values (origen.alumno_id,origen.asignatura_id,p_ciclo_extraordinario,origen.id,
      'EXTRAORDINARIO_'||p_numero,p_nota,true,
      case when p_nota >= (estado->>'minima')::numeric then 'ACREDITADA' else 'REPROBADA' end)
    returning * into guardada;
  elsif p_tipo='RECURSAMIENTO' then
    if not (estado->>'permite_recursamiento')::boolean then
      raise exception 'La materia ya no cumple las condiciones para recursar. Actualiza los intentos.' using errcode='40001';
    end if;
    if p_grupo is null or p_numero is not null or p_nota is not null or p_ciclo_extraordinario is not null then raise exception 'Elige un grupo para recursar.'; end if;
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

create or replace function public.calificaciones_regularizacion_v1(p_alumno uuid,p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  perform public._regularizacion_autorizar_v1();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',i.id,'asignatura',a.nombre,'clave',a.clave_legado,'plan',p.nombre,'clave_plan',p.clave_legado,
      'final_ordinaria',i.calificacion_final,'revision',i.updated_at,
      'estado',public._regularizacion_estado_v1(i.id),
      'extraordinarios',coalesce((select jsonb_agg(jsonb_build_object(
        'numero',case r.tipo_evaluacion when 'EXTRAORDINARIO_1' then 1 else 2 end,'ciclo_id',r.ciclo_id,
        'nombre',c.nombre,'tipo_periodo',c.tipo_periodo,'fecha_inicio',c.fecha_inicio
      ) order by r.tipo_evaluacion) from public.inscripciones_academicas r join public.ciclos_escolares c on c.id=r.ciclo_id
        where r.inscripcion_origen_id=i.id and r.tipo_evaluacion in ('EXTRAORDINARIO_1','EXTRAORDINARIO_2')),'[]'::jsonb),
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

-- Compatibilidad con clientes anteriores durante la publicación. El nuevo cliente siempre envía el ciclo real.
create or replace function public.calificaciones_guardar_intento_v1(
  p_origen uuid,p_revision timestamptz,p_tipo text,p_numero integer default null,
  p_nota numeric default null,p_grupo uuid default null
) returns uuid
language sql security definer set search_path=pg_catalog,public as $$
  select public.calificaciones_guardar_intento_v2(p_origen,p_revision,p_tipo,p_numero,p_nota,p_grupo,
    case when p_tipo='EXTRAORDINARIO' then (select i.ciclo_id from public.inscripciones_academicas i where i.id=p_origen) end)
$$;

revoke all on function public.calificaciones_guardar_intento_v2(uuid,timestamptz,text,integer,numeric,uuid,uuid) from public,anon;
grant execute on function public.calificaciones_guardar_intento_v2(uuid,timestamptz,text,integer,numeric,uuid,uuid) to authenticated;

commit;
