-- Ejecutar tras aplicar las migraciones, desplegar archivos-expediciones y configurar Vault.
-- Encola una llamada diaria a las 09:30 UTC. Volver a ejecutar actualiza el horario con el mismo nombre.
do $$
declare
  url text;
  longitud_secreto integer;
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null or to_regnamespace('net') is null then
    raise exception 'Habilita pg_cron y pg_net antes de programar la depuración.';
  end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'expediciones_proyecto_url';
  select char_length(decrypted_secret) into longitud_secreto
    from vault.decrypted_secrets where name = 'expediciones_cron_secret';
  if url is null or url !~ '^https://[a-z0-9]+\.supabase\.co/?$' or coalesce(longitud_secreto, 0) < 32 then
    raise exception 'Configura en Vault la URL del proyecto y el secreto de depuración (32 caracteres como mínimo).';
  end if;
  perform cron.schedule('depurar-pdf-expediciones', '30 9 * * *', $trabajo$
    select net.http_post(
      url := rtrim((select decrypted_secret from vault.decrypted_secrets where name = 'expediciones_proyecto_url'), '/')
        || '/functions/v1/archivos-expediciones',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-expediciones-cron',
        (select decrypted_secret from vault.decrypted_secrets where name = 'expediciones_cron_secret')),
      body := '{"accion":"depurar"}'::jsonb,
      timeout_milliseconds := 90000
    );
  $trabajo$);
end;
$$;
