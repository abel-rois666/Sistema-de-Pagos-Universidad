-- =============================================================================
-- VERIFICACIÓN POSTERIOR (SOLO LECTURA): COORDINADOR ACADEMICO solo DOCENTE
--                                        en Cumpleaños y felicitaciones
-- Fecha: 2026-12-29
-- NO modifica datos ni objetos. Ejecutar después de la migración aditiva.
-- =============================================================================

-- 1. Matriz completa de _cumpleanios_permitir_origen (5 roles x 3 orígenes)
--    Esperado para COORDINADOR ACADEMICO: ALUMNO = false, DOCENTE = true, ADMINISTRATIVO = false.
select
  r.rol,
  o.origen,
  public._cumpleanios_permitir_origen(r.rol, o.origen) as permitido
from (values
  ('ADMINISTRADOR'),
  ('STAFF COMUNICACION'),
  ('COORDINADOR RECURSOS HUMANOS'),
  ('COORDINADOR CONTROL ESCOLAR'),
  ('COORDINADOR ACADEMICO')
) as r(rol)
cross join (values ('ALUMNO'), ('DOCENTE'), ('ADMINISTRATIVO')) as o(origen)
order by r.rol, o.origen;

-- 2. Configuración de seguridad y privilegios de la función interna
select
  p.proname as funcion,
  p.proconfig as config_search_path,
  not has_function_privilege('anon', p.oid, 'execute') as anon_sin_execute,
  not has_function_privilege('authenticated', p.oid, 'execute') as authenticated_sin_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = '_cumpleanios_permitir_origen';
