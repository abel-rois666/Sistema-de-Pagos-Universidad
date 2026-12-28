-- =============================================================================
-- OPERACIÓN (SIN EJECUTAR): Programación de alertas Telegram con pg_cron + pg_net
-- Zona horaria objetivo: America/Mexico_City (UTC-6 estándar => 08:00 local = 14:00 UTC)
--
-- Prerrequisitos antes de ejecutar manualmente en Supabase SQL Editor:
--   1. Habilitar extensiones pg_cron y pg_net.
--   2. Guardar en Vault los secretos:
--        select vault.create_secret('https://<PROJECT_REF>.supabase.co', 'cuom_supabase_url');
--        select vault.create_secret('<CRON_SECRET_ALEATORIO>', 'cuom_cumpleanios_cron_secret');
--   3. Desplegar la Edge Function cumpleanios-telegram-notificar con el mismo
--      valor en el Secret CUMPLEANIOS_CRON_SECRET.
-- =============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Aviso diario (08:00 CDMX / 14:00 UTC)
select cron.schedule(
  'cuom_cumpleanios_diario',
  '0 14 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'cuom_supabase_url') || '/functions/v1/cumpleanios-telegram-notificar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Cron-Secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cuom_cumpleanios_cron_secret')
    ),
    body := jsonb_build_object('tipo', 'DIARIO')
  );
  $$
);

-- Resumen semanal (lunes 08:05 CDMX / 14:05 UTC)
select cron.schedule(
  'cuom_cumpleanios_semanal',
  '5 14 * * 1',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'cuom_supabase_url') || '/functions/v1/cumpleanios-telegram-notificar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Cron-Secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cuom_cumpleanios_cron_secret')
    ),
    body := jsonb_build_object('tipo', 'SEMANAL')
  );
  $$
);

-- Recordatorio de diseños pendientes (08:10 CDMX / 14:10 UTC)
select cron.schedule(
  'cuom_cumpleanios_pendientes_diseno',
  '10 14 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'cuom_supabase_url') || '/functions/v1/cumpleanios-telegram-notificar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Cron-Secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cuom_cumpleanios_cron_secret')
    ),
    body := jsonb_build_object('tipo', 'PENDIENTES_DISENO')
  );
  $$
);

-- Consulta de trabajos programados:
-- select jobid, jobname, schedule, active from cron.job where jobname like 'cuom_cumpleanios_%';
--
-- Para desactivar:
-- select cron.unschedule('cuom_cumpleanios_diario');
-- select cron.unschedule('cuom_cumpleanios_semanal');
-- select cron.unschedule('cuom_cumpleanios_pendientes_diseno');
