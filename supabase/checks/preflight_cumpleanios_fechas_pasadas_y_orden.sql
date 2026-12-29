-- =============================================================================
-- PREFLIGHT (SOLO LECTURA): Fechas pasadas con signo, ordenamiento reciente
--                            primero y filtro ocultar_pasados en Cumpleaños
-- Fecha: 2026-12-29
-- NO modifica datos ni objetos. Ejecutar antes de la migración aditiva.
-- =============================================================================

-- 1. Existencia de funciones base requeridas
select
  to_regprocedure('public.cumpleanios_consultar_v1(jsonb)') is not null as existe_consultar_v1,
  to_regprocedure('public._cumpleanios_poblacion_alcance(text,integer,text)') is not null as existe_poblacion_alcance,
  to_regprocedure('public._cumpleanios_fecha_celebracion(date,integer,text)') is not null as existe_fecha_celebracion;

-- 2. Seguridad y privilegios actuales de cumpleanios_consultar_v1
select
  p.proname as funcion,
  p.prosecdef as security_definer,
  p.proconfig as config_search_path,
  not has_function_privilege('anon', p.oid, 'execute') as anon_sin_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_con_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'cumpleanios_consultar_v1';
