-- Una fila legada de extraordinario sin ciclo ni calificaciones no agota ni bloquea un intento.
-- La fila se conserva en el historial y no se reasocia. Requiere 20261201124000.
begin;

do $preflight$
begin
  if position('historial_por_revisar' in coalesce(pg_get_functiondef(
    to_regprocedure('public._regularizacion_estado_v1(uuid)')), ''))=0 then
    raise exception 'Falta instalar 20261201124000_regularizacion_aislar_intentos_por_ciclo.sql.';
  end if;
end $preflight$;

create or replace function public._regularizacion_estado_v1(p_origen uuid) returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare
  origen public.inscripciones_academicas%rowtype;
  minima numeric;
  primera numeric;
  segunda numeric;
  recursamiento boolean;
  bloqueo text;
  motivo_revision boolean := false;
  historial_revision jsonb;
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

  -- Solo descarta un extraordinario de otro ciclo cuando ese ciclo tiene
  -- una única ordinaria elegible de la misma materia y del mismo alumno.
  with legados as (
    select i.id,i.ciclo_id,i.ciclo_legado,i.tipo_evaluacion,i.calificacion_final,
      t.tipo,c.nombre ciclo,c.tipo_periodo,c.fecha_inicio,
      i.ciclo_id=origen.ciclo_id and t.es_extra
        and not (t.tipo ~ '\m1(ER|RO|O)?\M' and t.tipo ~ '\m2(DO|O)?\M')
        and (i.calificacion_final=-555 or i.calificacion_final between 0 and 10) compatible
    from public.inscripciones_academicas i
    cross join lateral (select public._calificacion_tipo_v1(i.tipo_evaluacion) tipo,
      public._calificacion_es_extra_v1(i.tipo_evaluacion) es_extra) t
    left join public.ciclos_escolares c on c.id=i.ciclo_id
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id and i.inscripcion_origen_id is null
      and (t.es_extra or t.tipo ~ '\mRECURSAMIENTO\M')
      -- Una fila legada vacía no acredita que se haya presentado un extraordinario.
      and not (
        t.es_extra and i.ciclo_id is null and nullif(btrim(i.ciclo_legado),'') is null
        and i.calificacion_final is null and i.promedio_calculado is null
        and i.parcial_1 is null and i.parcial_2 is null and i.parcial_3 is null
        and i.id_observacion_certificacion is null
      )
      and not (
        t.es_extra and i.ciclo_id is distinct from origen.ciclo_id and exists (
          select 1 from public.inscripciones_academicas o
          where o.alumno_id=i.alumno_id and o.asignatura_id=i.asignatura_id and o.ciclo_id=i.ciclo_id
            and public._calificacion_tipo_v1(o.tipo_evaluacion)='ORDINARIO'
          having count(*)=1 and bool_and(o.calificacion_final=-555 or (o.calificacion_final=5 and 5<minima))
        )
      )
  )
  select count(*),count(*) filter(where compatible),
    coalesce(array_agg(calificacion_final) filter(where compatible and tipo ~ '\m1(ER|RO|O)?\M'),array[]::numeric[]),
    coalesce(array_agg(calificacion_final) filter(where compatible and tipo ~ '\m2(DO|O)?\M'),array[]::numeric[]),
    coalesce(array_agg(calificacion_final) filter(where compatible and tipo !~ '\m[12](ER|RO|DO|O)?\M'),array[]::numeric[]),
    coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'tipo',tipo_evaluacion,'calificacion',calificacion_final,
      'ciclo',coalesce(ciclo,nullif(btrim(ciclo_legado),''),'Sin ciclo identificado'),'tipo_periodo',tipo_periodo,
      'detalle',case when ciclo_id is null then 'El registro no tiene un ciclo vinculado.'
        when ciclo_id is distinct from origen.ciclo_id then 'El ciclo difiere del ordinario seleccionado.'
        when calificacion_final is null then 'El registro no tiene calificación.'
        when calificacion_final<>-555 and not calificacion_final between 0 and 10 then 'La calificación está fuera del rango esperado.'
        when not compatible then 'La clasificación del intento requiere revisión.'
        else 'Revisa su lugar en la secuencia de intentos.' end
    ) order by fecha_inicio desc nulls last,ciclo,tipo,id),'[]'::jsonb)
  into historicos,compatibles,legados_primero,legados_segundo,legados_sin_numero,historial_revision from legados;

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

  motivo_revision:=bloqueo is not null;
  if exists (select 1 from public.inscripciones_academicas i
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id
      and i.calificacion_final between minima and 10) then
    bloqueo:='La materia ya está acreditada.';
    motivo_revision:=false;
  elsif exists (select 1 from public.inscripciones_academicas i
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id
      and i.inscripcion_origen_id is not null and i.inscripcion_origen_id<>p_origen
      and i.tipo_evaluacion='RECURSAMIENTO' and i.calificacion_final is null) then
    bloqueo:='Ya hay un recursamiento pendiente para esta materia.';
    motivo_revision:=false;
  elsif exists (select 1 from public.inscripciones_academicas i
    where i.alumno_id=origen.alumno_id and i.asignatura_id=origen.asignatura_id and i.ciclo_id=origen.ciclo_id
      and i.id<>origen.id and public._calificacion_tipo_v1(i.tipo_evaluacion)='ORDINARIO') then
    bloqueo:='Hay inscripciones ordinarias duplicadas. Control Escolar debe revisar el historial.';
    motivo_revision:=false;
  end if;

  return jsonb_build_object(
    'minima',minima,'primera',primera,'segunda',segunda,'tiene_recursamiento',recursamiento,'bloqueo',bloqueo,
    'historial_por_revisar',case when motivo_revision then historial_revision else '[]'::jsonb end,
    'siguiente_extraordinario',case when bloqueo is not null or recursamiento or origen.calificacion_final is null or segunda is not null then null
      when primera=-555 or (primera>=0 and primera<minima) then 2
      when primera is null and (origen.calificacion_final=-555 or (origen.calificacion_final=5 and 5<minima)) then 1 end,
    'permite_recursamiento',coalesce(bloqueo is null and not recursamiento and origen.calificacion_final is not null and (
      origen.calificacion_final=-555 or primera=-555 or segunda=-555
      or (primera>=0 and primera<minima and segunda>=0 and segunda<minima)
    ),false)
  );
end $$;

commit;
