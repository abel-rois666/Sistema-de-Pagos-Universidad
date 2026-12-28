-- =============================================================================
-- PREFLIGHT DE SOLO LECTURA: Alcance exclusivo 'DOCENTES' en Telegram
-- Fecha: 2026-12-27
-- No modifica tablas, restricciones, funciones ni datos.
-- =============================================================================

-- 1. Verificar existencia de la tabla y las tres RPCs objetivo
with requisitos(objeto, tipo) as (
  values
    ('public.cumpleanios_telegram_destinos', 'tabla'),
    ('public.cumpleanios_gestionar_telegram_destino_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)', 'funcion'),
    ('public.cumpleanios_service_confirmar_envio_telegram_v1(jsonb)', 'funcion'),
    ('public._cumpleanios_poblacion_alcance(text,integer,text)', 'funcion')
)
select
  r.objeto,
  r.tipo,
  case
    when r.tipo = 'tabla' then to_regclass(r.objeto) is not null
    else to_regprocedure(r.objeto) is not null
  end as existe
from requisitos r
order by r.tipo, r.objeto;

-- 2. Inspeccionar todas las restricciones CHECK de cumpleanios_telegram_destinos
select
  c.conname as nombre_restriccion,
  array_agg(a.attname order by a.attnum) as columnas,
  pg_get_constraintdef(c.oid) as definicion
from pg_constraint c
left join unnest(c.conkey) as k(attnum) on true
left join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
where c.conrelid = 'public.cumpleanios_telegram_destinos'::regclass
  and c.contype = 'c'
group by c.conname, c.oid
order by c.conname;

-- 3. Distribución actual de alcances registrados en destinos de Telegram
select
  alcance,
  activo,
  permite_confirmar_envio,
  count(*) as destinos
from public.cumpleanios_telegram_destinos
group by alcance, activo, permite_confirmar_envio
order by alcance, activo desc;

-- 4. Verificar search_path y privilegios actuales de las tres RPCs
select
  p.proname as funcion,
  pg_get_function_identity_arguments(p.oid) as argumentos,
  p.prosecdef as security_definer,
  p.proconfig as config_search_path,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_puede_ejecutar,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_puede_ejecutar,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_puede_ejecutar
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'cumpleanios_gestionar_telegram_destino_v1',
    'cumpleanios_service_consultar_alcance_v1',
    'cumpleanios_service_confirmar_envio_telegram_v1'
  )
order by p.proname;
