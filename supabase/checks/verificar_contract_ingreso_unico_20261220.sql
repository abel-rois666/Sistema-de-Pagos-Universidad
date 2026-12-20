-- Solo lectura. Ejecutar en Supabase DESPUÉS de aplicar 20261220100000_contract_retirar_fecha_primer_ingreso_ciclo.sql.
select
  not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'inscripciones_ciclo'
      and column_name = 'fecha_primer_ingreso'
  ) as columna_retirada,
  position('columna_fecha_ingreso_retirada' in pg_get_functiondef('public.ic_configuracion()'::regprocedure)) > 0 as bandera_contract_activa,
  position('''version'', 6' in pg_get_functiondef('public.ic_configuracion()'::regprocedure)) > 0 as version_6_activa,
  position('fecha_primer_ingreso' in pg_get_functiondef('public.ic_validar_ingreso_canonico()'::regprocedure)) = 0 as trigger_sin_columna_vieja,
  position('anterior.fecha_primer_ingreso' in pg_get_functiondef('public.ic_contexto_revisado(uuid,uuid,jsonb,jsonb)'::regprocedure)) = 0 as contexto_sin_columna_vieja,
  case
    when to_regprocedure('public.ic_acreditar_911(jsonb)') is null then true
    else position('ic.fecha_primer_ingreso' in pg_get_functiondef('public.ic_acreditar_911(jsonb)'::regprocedure)) = 0
  end as puente_911_sin_columna_vieja,
  not has_function_privilege('authenticated', 'public.ic_validar_ingreso_canonico()', 'EXECUTE') as trigger_privado,
  not has_function_privilege('authenticated', 'public.ic_contexto_revisado(uuid,uuid,jsonb,jsonb)', 'EXECUTE') as helper_contexto_privado;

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
  (select count(*) from public.inscripciones_ciclo_fecha_ingreso_respaldo) as filas_respaldadas_conservadas,
  (select count(*) from public.inscripciones_programa_ingreso) as registros_unicos_ingreso,
  (
    select count(*)
    from public.inscripciones_ciclo ic
    left join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = ic.alumno_programa_id
    where ic.estado <> 'CANCELADA'
      and ic.tipo_ingreso = 'PRIMER_INGRESO'
      and (
        ipi.alumno_programa_id is null
        or ipi.calidad not in ('DOCUMENTADA', 'APROXIMADA')
        or (ipi.fecha is null and ipi.ciclo_id is distinct from ic.ciclo_id)
      )
  ) as primer_ingreso_sin_maestro;
