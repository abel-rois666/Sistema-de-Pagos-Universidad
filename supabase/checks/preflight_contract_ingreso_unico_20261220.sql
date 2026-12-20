-- Solo lectura. Ejecutar en Supabase ANTES de aplicar 20261220100000_contract_retirar_fecha_primer_ingreso_ciclo.sql.
-- Verifica que Etapa 1 está consolidada, que el respaldo está completo y detecta cualquier dependencia restante
-- sobre public.inscripciones_ciclo.fecha_primer_ingreso antes de retirar la columna (Etapa 3 / Contract).

select
  to_regclass('public.inscripciones_ciclo') as inscripciones_ciclo,
  to_regclass('public.inscripciones_programa_ingreso') as ingreso_maestro,
  to_regclass('public.inscripciones_ciclo_fecha_ingreso_respaldo') as respaldo_etapa_1,
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'inscripciones_ciclo'
      and column_name = 'fecha_primer_ingreso'
  ) as columna_aun_presente;

select
  (
    select count(*)
    from public.inscripciones_ciclo ic
    left join public.inscripciones_programa_ingreso ipi
      on ipi.alumno_programa_id = ic.alumno_programa_id
    where ic.estado <> 'CANCELADA'
      and ic.fecha_primer_ingreso is not null
      and ipi.alumno_programa_id is null
  ) as activas_sin_consolidar,
  (
    select count(*)
    from public.inscripciones_ciclo ic
    join public.inscripciones_programa_ingreso ipi
      on ipi.alumno_programa_id = ic.alumno_programa_id
    where ic.estado <> 'CANCELADA'
      and ic.fecha_primer_ingreso is not null
      and ic.fecha_primer_ingreso is distinct from ipi.fecha
  ) as discrepancias_vs_maestro,
  (
    select count(*)
    from public.inscripciones_ciclo ic
    left join public.inscripciones_ciclo_fecha_ingreso_respaldo r
      on r.inscripcion_id = ic.id
    where ic.estado <> 'CANCELADA'
      and ic.fecha_primer_ingreso is not null
      and r.inscripcion_id is null
  ) as activas_sin_respaldo,
  (
    select count(*)
    from public.inscripciones_ciclo ic
    left join public.inscripciones_programa_ingreso ipi
      on ipi.alumno_programa_id = ic.alumno_programa_id
    where ic.estado <> 'CANCELADA'
      and ic.tipo_ingreso = 'PRIMER_INGRESO'
      and (
        ipi.alumno_programa_id is null
        or ipi.calidad not in ('DOCUMENTADA', 'APROXIMADA')
        or (ipi.fecha is null and ipi.ciclo_id is distinct from ic.ciclo_id)
      )
  ) as primer_ingreso_sin_maestro;

-- Inspección informativa de funciones o vistas que aún mencionen fecha_primer_ingreso fuera del conjunto conocido.
select
  'funcion' as objeto_tipo,
  n.nspname || '.' || p.proname as nombre_objeto
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and pg_get_functiondef(p.oid) ilike '%fecha_primer_ingreso%'
  and pg_get_functiondef(p.oid) ilike '%inscripciones_ciclo%'
  and p.proname not in (
    'ic_validar_ingreso_canonico',
    'ic_guardar_lote',
    'ic_contexto_revisado',
    'ic_acreditar_911',
    'ic_validar_preparacion',
    'ic_promover_alumno'
  )
union all
select
  'vista' as objeto_tipo,
  schemaname || '.' || viewname as nombre_objeto
from pg_views
where schemaname = 'public'
  and definition ilike '%fecha_primer_ingreso%'
  and definition ilike '%inscripciones_ciclo%';
