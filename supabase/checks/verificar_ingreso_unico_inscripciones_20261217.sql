-- Solo lectura. Ejecutar en Supabase DESPUÉS de aplicar 20261217120000_ingreso_unico_en_programa.sql.
select
  c.relname,
  c.relrowsecurity,
  not has_table_privilege('authenticated', c.oid, 'INSERT') as sin_alta_directa,
  not has_table_privilege('authenticated', c.oid, 'UPDATE') as sin_cambio_directo,
  not has_table_privilege('authenticated', c.oid, 'DELETE') as sin_borrado_directo,
  not has_table_privilege('anon', c.oid, 'SELECT') as sin_lectura_anonima
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'inscripciones_ciclo_fecha_ingreso_respaldo',
    'inscripciones_programa_ingreso',
    'inscripciones_programa_ingreso_historial'
  );

select
  to_regprocedure('public.ic_guardar_lote(uuid,jsonb)') is not null as guardar_lote_ok,
  to_regprocedure('public.ic_configuracion()') is not null as config_ok,
  position('actualizar_ingreso_programa' in pg_get_functiondef('public.ic_guardar_lote(uuid,jsonb)'::regprocedure)) > 0 as escritura_maestra_activa,
  position('ingreso_unico_programa' in pg_get_functiondef('public.ic_configuracion()'::regprocedure)) > 0 as bandera_ingreso_unico_activa,
  not has_function_privilege('authenticated', 'public.ic_contexto_revisado(uuid,uuid,jsonb,jsonb)', 'EXECUTE') as helper_contexto_privado,
  not has_function_privilege('authenticated', 'public.ic_validar_preparacion(uuid,uuid,uuid,uuid,jsonb)', 'EXECUTE') as helper_validar_privado,
  not has_function_privilege('authenticated', 'public.ic_validar_ingreso_canonico()', 'EXECUTE') as trigger_privado,
  case
    when to_regprocedure('public.ic_acreditar_911(jsonb)') is null then true
    else position('inscripciones_programa_ingreso' in pg_get_functiondef('public.ic_acreditar_911(jsonb)'::regprocedure)) > 0
  end as puente_911_unificado;

select
  (select count(*) from public.inscripciones_ciclo_fecha_ingreso_respaldo) as filas_respaldadas,
  (select count(*) from public.inscripciones_programa_ingreso) as registros_unicos_ingreso,
  (
    select count(*)
    from public.inscripciones_ciclo ic
    left join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = ic.alumno_programa_id
    where ic.estado <> 'CANCELADA'
      and ic.tipo_ingreso = 'PRIMER_INGRESO'
      and ic.fecha_primer_ingreso is null
      and ipi.alumno_programa_id is null
  ) as primer_ingreso_sin_registro_maestro;
