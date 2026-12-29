-- =============================================================================
-- PREFLIGHT (SOLO LECTURA): Restringir COORDINADOR ACADEMICO a DOCENTE
--                            en el módulo de Cumpleaños y felicitaciones
-- Fecha: 2026-12-29
-- NO modifica datos ni objetos. Ejecutar antes de la migración aditiva.
-- =============================================================================

-- 1. Existencia de funciones base requeridas
select
  to_regprocedure('public._cumpleanios_permitir_origen(text,text)') is not null as existe_permitir_origen,
  to_regprocedure('public._cumpleanios_poblacion_alcance(text,integer,text)') is not null as existe_poblacion_alcance,
  to_regclass('public.cumpleanios_telegram_destinos') is not null as existe_telegram_destinos;

-- 2. Comportamiento actual de _cumpleanios_permitir_origen para COORDINADOR ACADEMICO
select
  o.origen,
  public._cumpleanios_permitir_origen('COORDINADOR ACADEMICO', o.origen) as permitido_actual
from (values ('ALUMNO'), ('DOCENTE'), ('ADMINISTRATIVO')) as o(origen)
order by o.origen;

-- 3. Informativo: destinos activos de Telegram que usan alcance = 'ACADEMICO'
--    (Esta migración no cambia cumpleanios_service_consultar_alcance_v1 ni Telegram).
select
  count(*) filter (where activo is true) as destinos_academico_activos,
  count(*) as destinos_academico_total
from public.cumpleanios_telegram_destinos
where alcance = 'ACADEMICO';
