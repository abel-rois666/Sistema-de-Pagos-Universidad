-- =============================================================================
-- VERIFICACIÓN POSTERIOR (SOLO LECTURA): Alcance 'DOCENTES' en Telegram
-- Fecha: 2026-12-27
-- Ejecutar en Supabase SQL Editor después de aplicar
-- 20261227190000_cumpleanios_telegram_alcance_docentes.sql.
-- =============================================================================

-- 1. Confirmar CHECK de alcance (incluye 'DOCENTES' y conserva 'CONTROL_ESCOLAR')
--    y vigencia de cumpleanios_telegram_comunicacion_sin_confirmacion
select
  c.conname as nombre_restriccion,
  pg_get_constraintdef(c.oid) as definicion,
  pg_get_constraintdef(c.oid) like '%DOCENTES%' as incluye_docentes,
  pg_get_constraintdef(c.oid) like '%CONTROL_ESCOLAR%' as conserva_control_escolar
from pg_constraint c
where c.conrelid = 'public.cumpleanios_telegram_destinos'::regclass
  and c.contype = 'c'
order by c.conname;

-- 2. Confirmar SECURITY DEFINER, search_path fijo y privilegios mínimos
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

-- 3. Confirmar que el cuerpo de confirmar_envio valida estrictamente DOCENTES -> DOCENTE
select
  p.proname,
  pg_get_functiondef(p.oid) like '%DOCENTES%' as valida_docentes,
  pg_get_functiondef(p.oid) like '%v_origen_permitido%' as valida_origen_por_alcance
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'cumpleanios_service_consultar_alcance_v1',
    'cumpleanios_service_confirmar_envio_telegram_v1'
  )
order by p.proname;
