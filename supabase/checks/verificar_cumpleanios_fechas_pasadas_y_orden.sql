-- =============================================================================
-- VERIFICACIÓN POSTERIOR (SOLO LECTURA): Fechas pasadas con signo, ordenamiento
--                                        recientes primero y ocultar_pasados
-- Fecha: 2026-12-29
-- NO modifica datos ni objetos. Ejecutar después de la migración aditiva.
-- =============================================================================

select
  p.proname as funcion,
  p.prosecdef as security_definer,
  p.proconfig as config_search_path,
  not has_function_privilege('anon', p.oid, 'execute') as anon_sin_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_con_execute,
  position('ocultar_pasados' in pg_get_functiondef(p.oid)) > 0 as incluye_ocultar_pasados,
  position('-b.dias_restantes' in pg_get_functiondef(p.oid)) > 0 as incluye_orden_recientes_primero
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'cumpleanios_consultar_v1';
