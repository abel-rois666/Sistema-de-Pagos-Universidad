-- =============================================================================
-- MIGRACIÓN ADITIVA: Google Drive único (0 MB Storage) + caché telegram_file_id
-- Fecha: 2026-12-28
-- PREPARADA LOCALMENTE. NO EJECUTADA CONTRA SUPABASE POR ESTE AGENTE.
--
-- No modifica 20261222140000_comunidad_cumpleanios.sql ni
-- 20261227190000_cumpleanios_telegram_alcance_docentes.sql.
--
-- Cambios:
--   1. Agrega columna telegram_file_id a public.cumpleanios_disenos.
--   2. Actualiza cumpleanios_service_registrar_diseno_v1 para permitir
--      storage_path = null y limpiar telegram_file_id cuando se reemplaza el diseño.
--   3. Crea cumpleanios_service_guardar_telegram_file_id_v1 (solo service_role).
--   4. Actualiza cumpleanios_service_consultar_alcance_v1 (conservando 'DOCENTES'
--      y 'CONTROL_ESCOLAR') exponiendo drive_file_id, telegram_file_id,
--      mime_type y nombre_archivo.
--   5. Conserva SECURITY DEFINER, SET search_path = pg_catalog, public y
--      privilegios exclusivos de service_role.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Comprobación de prerequisitos
-- -----------------------------------------------------------------------------
do $preflight$
begin
  if to_regclass('public.cumpleanios_disenos') is null
     or to_regprocedure('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)') is null
     or to_regprocedure('public.cumpleanios_service_registrar_diseno_v1(jsonb)') is null
     or to_regprocedure('public._cumpleanios_poblacion_alcance(text,integer,text)') is null then
    raise exception 'Faltan objetos prerequisito del módulo de cumpleaños. Ejecuta primero preflight_cumpleanios_drive_y_telegram_foto.sql.';
  end if;
end $preflight$;

-- -----------------------------------------------------------------------------
-- 1. Columna para reutilizar el file_id asignado por Telegram (Opción C)
-- -----------------------------------------------------------------------------
alter table public.cumpleanios_disenos
  add column if not exists telegram_file_id text;

-- -----------------------------------------------------------------------------
-- 2. Actualizar cumpleanios_service_registrar_diseno_v1
--    - Permite almacenar storage_path = null para nuevos diseños (solo Drive).
--    - Invalida telegram_file_id cuando cambia drive_file_id o se envía null.
-- -----------------------------------------------------------------------------
create or replace function public.cumpleanios_service_registrar_diseno_v1(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_origen text := upper(trim(coalesce(p_payload->>'persona_origen', '')));
  v_persona_id uuid := nullif(p_payload->>'persona_id', '')::uuid;
  v_anio integer := nullif(p_payload->>'anio', '')::integer;
  v_actor_uid uuid := nullif(p_payload->>'actor_uid', '')::uuid;
  v_actor_rol text := nullif(trim(coalesce(p_payload->>'actor_rol', '')), '');
  v_fila public.cumpleanios_disenos%rowtype;
begin
  if v_origen not in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO') or v_persona_id is null or v_anio is null then
    raise exception 'Datos de diseño incompletos.';
  end if;

  insert into public.cumpleanios_disenos (
    persona_origen, persona_id, anio,
    drive_file_id, drive_carpeta_id, drive_url_archivo, drive_enlace_publico,
    drive_permiso_publico_id, enlace_publico_activo,
    storage_path, mime_type, tamano_bytes, nombre_archivo,
    telegram_file_id,
    origen_diseno, entregado_anual, entregado_en, entregado_por,
    notas, subido_por, actualizado_en
  ) values (
    v_origen, v_persona_id, v_anio,
    nullif(p_payload->>'drive_file_id', ''),
    nullif(p_payload->>'drive_carpeta_id', ''),
    nullif(p_payload->>'drive_url_archivo', ''),
    nullif(p_payload->>'drive_enlace_publico', ''),
    nullif(p_payload->>'drive_permiso_publico_id', ''),
    coalesce((p_payload->>'enlace_publico_activo')::boolean, false),
    nullif(p_payload->>'storage_path', ''),
    nullif(p_payload->>'mime_type', ''),
    nullif(p_payload->>'tamano_bytes', '')::integer,
    nullif(p_payload->>'nombre_archivo', ''),
    nullif(p_payload->>'telegram_file_id', ''),
    coalesce(nullif(p_payload->>'origen_diseno', ''), 'SUBIDA_DIRECTA'),
    coalesce((p_payload->>'entregado_anual')::boolean, false),
    case when coalesce((p_payload->>'entregado_anual')::boolean, false) then now() else null end,
    case when coalesce((p_payload->>'entregado_anual')::boolean, false) then v_actor_uid else null end,
    nullif(p_payload->>'notas', ''),
    v_actor_uid,
    now()
  )
  on conflict (persona_origen, persona_id, anio) do update set
    drive_file_id = coalesce(nullif(p_payload->>'drive_file_id', ''), public.cumpleanios_disenos.drive_file_id),
    drive_carpeta_id = coalesce(nullif(p_payload->>'drive_carpeta_id', ''), public.cumpleanios_disenos.drive_carpeta_id),
    drive_url_archivo = coalesce(nullif(p_payload->>'drive_url_archivo', ''), public.cumpleanios_disenos.drive_url_archivo),
    drive_enlace_publico = case when p_payload ? 'drive_enlace_publico' then nullif(p_payload->>'drive_enlace_publico', '') else public.cumpleanios_disenos.drive_enlace_publico end,
    drive_permiso_publico_id = case when p_payload ? 'drive_permiso_publico_id' then nullif(p_payload->>'drive_permiso_publico_id', '') else public.cumpleanios_disenos.drive_permiso_publico_id end,
    enlace_publico_activo = case when p_payload ? 'enlace_publico_activo' then coalesce((p_payload->>'enlace_publico_activo')::boolean, false) else public.cumpleanios_disenos.enlace_publico_activo end,
    storage_path = case when p_payload ? 'storage_path' then nullif(p_payload->>'storage_path', '') else public.cumpleanios_disenos.storage_path end,
    mime_type = coalesce(nullif(p_payload->>'mime_type', ''), public.cumpleanios_disenos.mime_type),
    tamano_bytes = coalesce(nullif(p_payload->>'tamano_bytes', '')::integer, public.cumpleanios_disenos.tamano_bytes),
    nombre_archivo = coalesce(nullif(p_payload->>'nombre_archivo', ''), public.cumpleanios_disenos.nombre_archivo),
    telegram_file_id = case
      when p_payload ? 'telegram_file_id' then nullif(p_payload->>'telegram_file_id', '')
      when p_payload ? 'drive_file_id' then null
      else public.cumpleanios_disenos.telegram_file_id
    end,
    origen_diseno = case when p_payload ? 'origen_diseno' then coalesce(nullif(p_payload->>'origen_diseno', ''), public.cumpleanios_disenos.origen_diseno) else public.cumpleanios_disenos.origen_diseno end,
    entregado_anual = case when p_payload ? 'entregado_anual' then coalesce((p_payload->>'entregado_anual')::boolean, false) else public.cumpleanios_disenos.entregado_anual end,
    entregado_en = case
      when p_payload ? 'entregado_anual' and coalesce((p_payload->>'entregado_anual')::boolean, false) then coalesce(public.cumpleanios_disenos.entregado_en, now())
      when p_payload ? 'entregado_anual' and not coalesce((p_payload->>'entregado_anual')::boolean, false) then null
      else public.cumpleanios_disenos.entregado_en
    end,
    entregado_por = case when p_payload ? 'entregado_anual' then v_actor_uid else public.cumpleanios_disenos.entregado_por end,
    notas = case when p_payload ? 'notas' then nullif(p_payload->>'notas', '') else public.cumpleanios_disenos.notas end,
    subido_por = coalesce(v_actor_uid, public.cumpleanios_disenos.subido_por),
    actualizado_en = now()
  returning * into v_fila;

  insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_uid, actor_rol, detalle)
  values (
    coalesce(nullif(p_payload->>'accion_auditoria', ''), 'REGISTRAR_DISENO'),
    'cumpleanios_disenos',
    v_fila.id::text,
    v_actor_uid,
    v_actor_rol,
    jsonb_build_object('persona_origen', v_origen, 'persona_id', v_persona_id, 'anio', v_anio, 'entregado_anual', v_fila.entregado_anual)
  );

  return to_jsonb(v_fila);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Nueva RPC exclusiva service_role para cachear el file_id de Telegram
-- -----------------------------------------------------------------------------
create or replace function public.cumpleanios_service_guardar_telegram_file_id_v1(
  p_origen text,
  p_persona_id uuid,
  p_anio integer,
  p_file_id text
)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_origen text := upper(trim(coalesce(p_origen, '')));
  v_file_id text := nullif(trim(coalesce(p_file_id, '')), '');
  v_filas integer := 0;
begin
  if v_origen not in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')
     or p_persona_id is null
     or p_anio is null
     or p_anio not between 2020 and 2100 then
    return false;
  end if;

  update public.cumpleanios_disenos
  set telegram_file_id = v_file_id,
      actualizado_en = now()
  where persona_origen = v_origen
    and persona_id = p_persona_id
    and anio = p_anio;

  get diagnostics v_filas = row_count;
  return v_filas > 0;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Actualizar cumpleanios_service_consultar_alcance_v1
--    Conserva 'DOCENTES' y 'CONTROL_ESCOLAR'; añade drive_file_id,
--    telegram_file_id, mime_type y nombre_archivo.
-- -----------------------------------------------------------------------------
create or replace function public.cumpleanios_service_consultar_alcance_v1(
  p_alcance text,
  p_filtros jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_alcance text := upper(trim(coalesce(p_alcance, '')));
  v_rol_simulado text;
  v_es_comunicacion boolean;
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_cfg public.cumpleanios_configuracion%rowtype;
  v_anio integer := coalesce(nullif(p_filtros->>'anio', '')::integer, extract(year from v_hoy)::integer);
  v_tipo text := upper(coalesce(nullif(trim(p_filtros->>'tipo'), ''), 'HOY'));
  v_filas jsonb;
begin
  v_rol_simulado := case v_alcance
    when 'ADMIN' then 'ADMINISTRADOR'
    when 'RH' then 'COORDINADOR RECURSOS HUMANOS'
    when 'CONTROL_ESCOLAR' then 'COORDINADOR CONTROL ESCOLAR'
    when 'ACADEMICO' then 'COORDINADOR ACADEMICO'
    when 'DOCENTES' then 'COORDINADOR ACADEMICO'
    when 'COMUNICACION' then 'STAFF COMUNICACION'
    else null
  end;
  if v_rol_simulado is null then
    raise exception 'Alcance de servicio inválido.';
  end if;
  v_es_comunicacion := (v_rol_simulado = 'STAFF COMUNICACION');

  select * into v_cfg from public.cumpleanios_configuracion where id is true;
  if not found then
    v_cfg.regla_29_feb := '28_FEB';
    v_cfg.dias_anticipacion_diseno := 7;
    v_cfg.dias_anticipacion_semana := 7;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'persona_origen', b.persona_origen,
    'persona_id', b.persona_id,
    'anio', v_anio,
    'nombre_completo', b.nombre_completo,
    'subtitulo', b.subtitulo,
    'clave', b.clave,
    'fecha_celebracion', b.fecha_celebracion,
    'dias_restantes', b.dias_restantes,
    'entregado_anual', coalesce(d.entregado_anual, false),
    'drive_file_id', d.drive_file_id,
    'telegram_file_id', d.telegram_file_id,
    'mime_type', d.mime_type,
    'nombre_archivo', d.nombre_archivo,
    'drive_enlace_publico', d.drive_enlace_publico,
    'enlace_publico_activo', coalesce(d.enlace_publico_activo, false),
    'envio_estado', case when v_es_comunicacion then null else coalesce(e.estado, 'PENDIENTE') end,
    'whatsapp_telefono', case when v_es_comunicacion then null else public._cumpleanios_normalizar_tel_mx(b.telefono) end
  ) order by b.dias_restantes, b.nombre_completo), '[]'::jsonb)
  into v_filas
  from (
    select
      p.*,
      case
        when p.fecha_celebracion is null then null
        when p.fecha_celebracion >= v_hoy then (p.fecha_celebracion - v_hoy)
        else (public._cumpleanios_fecha_celebracion(p.fecha_nacimiento, v_anio + 1, v_cfg.regla_29_feb) - v_hoy)
      end as dias_restantes
    from public._cumpleanios_poblacion_alcance(v_rol_simulado, v_anio, v_cfg.regla_29_feb) p
  ) b
  left join public.cumpleanios_disenos d
    on d.persona_origen = b.persona_origen and d.persona_id = b.persona_id and d.anio = v_anio
  left join public.cumpleanios_envios e
    on e.persona_origen = b.persona_origen and e.persona_id = b.persona_id and e.anio = v_anio
  left join public.cumpleanios_preferencias_persona pref
    on pref.persona_origen = b.persona_origen and pref.persona_id = b.persona_id
  where not coalesce(pref.no_felicitar, false)
    and (v_alcance <> 'DOCENTES' or b.persona_origen = 'DOCENTE')
    and (
      case v_tipo
        when 'HOY' then b.fecha_celebracion = v_hoy
        when 'SEMANA' then b.fecha_celebracion is not null and b.dias_restantes between 0 and v_cfg.dias_anticipacion_semana
        when 'PENDIENTES' then b.fecha_celebracion is not null and b.dias_restantes between 0 and v_cfg.dias_anticipacion_diseno and not coalesce(d.entregado_anual, false)
        else false
      end
    );

  return jsonb_build_object('fecha_hoy', v_hoy, 'anio', v_anio, 'alcance', v_alcance, 'registros', v_filas);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Privilegios exclusivos de service_role
-- -----------------------------------------------------------------------------
revoke all on function public.cumpleanios_service_registrar_diseno_v1(jsonb) from public, anon, authenticated;
revoke all on function public.cumpleanios_service_guardar_telegram_file_id_v1(text, uuid, integer, text) from public, anon, authenticated;
revoke all on function public.cumpleanios_service_consultar_alcance_v1(text, jsonb) from public, anon, authenticated;

grant execute on function public.cumpleanios_service_registrar_diseno_v1(jsonb) to service_role;
grant execute on function public.cumpleanios_service_guardar_telegram_file_id_v1(text, uuid, integer, text) to service_role;
grant execute on function public.cumpleanios_service_consultar_alcance_v1(text, jsonb) to service_role;

commit;
