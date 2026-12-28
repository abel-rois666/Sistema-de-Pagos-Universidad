-- =============================================================================
-- VERIFICACIÓN POSTERIOR (SOLO LECTURA): Comunidad Universitaria -> Cumpleaños
-- Ejecutar en Supabase SQL Editor después de aplicar la migración.
-- =============================================================================

-- 1. Confirmar que usuarios_rol_check incluye 'STAFF COMUNICACION'
select
  c.conname,
  pg_get_constraintdef(c.oid) as definicion,
  pg_get_constraintdef(c.oid) like '%STAFF COMUNICACION%' as incluye_staff_comunicacion
from pg_constraint c
where c.conrelid = 'public.usuarios'::regclass
  and c.conname = 'usuarios_rol_check';

-- 2. Confirmar RLS activa y privilegios directos revocados en las 8 tablas
select
  c.relname as tabla,
  c.relrowsecurity as rls_activa,
  not has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') as anon_sin_acceso,
  not has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE') as auth_sin_acceso_directo
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'cumpleanios_configuracion',
    'cumpleanios_plantillas',
    'cumpleanios_disenos',
    'cumpleanios_envios',
    'cumpleanios_preferencias_persona',
    'cumpleanios_telegram_destinos',
    'cumpleanios_telegram_bitacora',
    'cumpleanios_auditoria'
  )
order by c.relname;

-- 3. Confirmar permisos EXECUTE y search_path fijo de las RPCs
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
  and p.proname like 'cumpleanios_%'
order by p.proname;

-- 4. Confirmar políticas AS RESTRICTIVE de aislamiento para STAFF COMUNICACION
select
  tablename,
  policyname,
  permissive,
  cmd,
  qual
from pg_policies
where schemaname = 'public'
  and policyname like 'bloqueo_staff_comunicacion%'
order by tablename, policyname;

-- 5. Confirmar semillas predeterminadas de plantillas y restricción en destinos Telegram
select perfil, nombre, activa, predeterminada
from public.cumpleanios_plantillas
order by perfil, predeterminada desc, nombre;

select
  conname,
  pg_get_constraintdef(oid) as definicion
from pg_constraint
where conrelid = 'public.cumpleanios_telegram_destinos'::regclass
  and conname = 'cumpleanios_telegram_comunicacion_sin_confirmacion';
