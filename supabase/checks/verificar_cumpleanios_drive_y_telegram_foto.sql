-- =============================================================================
-- VERIFICACIÓN POSTERIOR (SOLO LECTURA): Google Drive único + telegram_file_id
-- Fecha: 2026-12-28
-- Ejecutar en Supabase SQL Editor después de aplicar
-- 20261228123000_cumpleanios_drive_y_telegram_foto.sql.
-- =============================================================================

-- 1. Confirmar columna telegram_file_id
select
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'cumpleanios_disenos'
  and column_name = 'telegram_file_id';

-- 2. Confirmar SECURITY DEFINER, search_path fijo y privilegios exclusivos de service_role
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
    'cumpleanios_service_registrar_diseno_v1',
    'cumpleanios_service_guardar_telegram_file_id_v1',
    'cumpleanios_service_consultar_alcance_v1'
  )
order by p.proname;

-- 3. Confirmar campos nuevos expuestos y preservación de DOCENTES en consultar_alcance
select
  pg_get_functiondef('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)'::regprocedure) like '%telegram_file_id%' as expone_telegram_file_id,
  pg_get_functiondef('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)'::regprocedure) like '%drive_file_id%' as expone_drive_file_id,
  pg_get_functiondef('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)'::regprocedure) like '%DOCENTES%' as conserva_docentes;
