-- =============================================================================
-- MIGRACIÓN ADITIVA: Restringir COORDINADOR ACADEMICO únicamente a DOCENTE
--                    dentro del módulo de Cumpleaños y felicitaciones
-- Fecha: 2026-12-29
-- PREPARADA LOCALMENTE. NO EJECUTADA CONTRA SUPABASE POR ESTE AGENTE.
--
-- No modifica migraciones previas ya aplicadas.
-- Alcance exclusivo: public._cumpleanios_permitir_origen(text, text), usada
-- únicamente por las RPCs del módulo de Cumpleaños (no altera ningún otro
-- módulo escolar, académico, de reportes ni de alumnos).
--
-- Nota sobre Telegram: no modifica cumpleanios_service_consultar_alcance_v1
-- ni cumpleanios_telegram_destinos (en producción los grupos usan ADMIN,
-- CONTROL_ESCOLAR, COMUNICACION, DOCENTES y RH).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Comprobación de prerequisito
-- -----------------------------------------------------------------------------
do $preflight$
begin
  if to_regprocedure('public._cumpleanios_permitir_origen(text,text)') is null then
    raise exception 'Falta public._cumpleanios_permitir_origen(text,text). Ejecuta primero preflight_cumpleanios_academico_solo_docentes.sql.';
  end if;
end $preflight$;

-- -----------------------------------------------------------------------------
-- 1. Actualizar matriz de orígenes permitidos por rol en Cumpleaños
--    Único cambio: COORDINADOR ACADEMICO -> solo 'DOCENTE'
--    (incluye personal con doble función docente + administrativo; excluye
--    alumnos y administrativos puros).
-- -----------------------------------------------------------------------------
create or replace function public._cumpleanios_permitir_origen(p_rol text, p_origen text)
returns boolean
language sql immutable set search_path = pg_catalog, public as $$
  select case p_rol
    when 'ADMINISTRADOR' then p_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')
    when 'STAFF COMUNICACION' then p_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')
    when 'COORDINADOR RECURSOS HUMANOS' then p_origen = 'ADMINISTRATIVO'
    when 'COORDINADOR CONTROL ESCOLAR' then p_origen = 'ALUMNO'
    when 'COORDINADOR ACADEMICO' then p_origen = 'DOCENTE'
    else false
  end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Conservar privilegios mínimos (solo uso interno por RPCs SECURITY DEFINER)
-- -----------------------------------------------------------------------------
revoke all on function public._cumpleanios_permitir_origen(text, text) from public, anon, authenticated;

commit;
