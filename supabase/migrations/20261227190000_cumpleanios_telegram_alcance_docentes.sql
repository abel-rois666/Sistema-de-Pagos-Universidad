-- =============================================================================
-- MIGRACIÓN ADITIVA: Alcance exclusivo 'DOCENTES' para destinos de Telegram
-- Fecha: 2026-12-27
-- PREPARADA LOCALMENTE. NO EJECUTADA CONTRA SUPABASE POR ESTE AGENTE.
--
-- Nota de compatibilidad:
--   La migración base 20261222140000_comunidad_cumpleanios.sql (ya aplicada en
--   producción) utiliza el código canónico 'CONTROL_ESCOLAR'. Esta migración lo
--   conserva intacto para no romper filas existentes ni el frontend vigente, y
--   añade el nuevo alcance exclusivo 'DOCENTES'.
--
-- Cambios:
--   1. Reemplaza dinámicamente el CHECK exclusivo de columna 'alcance' en
--      public.cumpleanios_telegram_destinos (sin tocar la restricción
--      cumpleanios_telegram_comunicacion_sin_confirmacion).
--   2. Actualiza cumpleanios_gestionar_telegram_destino_v1 para admitir 'DOCENTES'.
--   3. Actualiza cumpleanios_service_consultar_alcance_v1 para que 'DOCENTES'
--      devuelva únicamente persona_origen = 'DOCENTE' (incluye doble función).
--   4. Actualiza cumpleanios_service_confirmar_envio_telegram_v1 con validación
--      estricta de correspondencia entre persona_origen y alcance del chat_id.
--   5. Conserva SECURITY DEFINER, SET search_path = pg_catalog, public y
--      privilegios mínimos.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Comprobación de prerequisitos
-- -----------------------------------------------------------------------------
do $preflight$
begin
  if to_regclass('public.cumpleanios_telegram_destinos') is null
     or to_regprocedure('public.cumpleanios_gestionar_telegram_destino_v1(jsonb)') is null
     or to_regprocedure('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)') is null
     or to_regprocedure('public.cumpleanios_service_confirmar_envio_telegram_v1(jsonb)') is null
     or to_regprocedure('public._cumpleanios_poblacion_alcance(text,integer,text)') is null then
    raise exception 'Faltan objetos prerequisito del módulo de cumpleaños. Ejecuta primero preflight_cumpleanios_telegram_docentes.sql.';
  end if;
end $preflight$;

-- -----------------------------------------------------------------------------
-- 1. Ampliar CHECK exclusivo de cumpleanios_telegram_destinos.alcance
--    Se eliminan únicamente CHECKs que referencian exclusivamente a 'alcance',
--    conservando intacto cumpleanios_telegram_comunicacion_sin_confirmacion.
-- -----------------------------------------------------------------------------
do $alcance_check$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.cumpleanios_telegram_destinos'::regclass
      and c.contype = 'c'
      and array_length(c.conkey, 1) = 1
      and a.attname = 'alcance'
  loop
    execute format('alter table public.cumpleanios_telegram_destinos drop constraint if exists %I', v_conname);
  end loop;

  alter table public.cumpleanios_telegram_destinos
    add constraint cumpleanios_telegram_destinos_alcance_check
    check (alcance in ('ADMIN', 'RH', 'CONTROL_ESCOLAR', 'ACADEMICO', 'COMUNICACION', 'DOCENTES'));
end $alcance_check$;

-- -----------------------------------------------------------------------------
-- 2. Actualizar cumpleanios_gestionar_telegram_destino_v1 para aceptar 'DOCENTES'
-- -----------------------------------------------------------------------------
create or replace function public.cumpleanios_gestionar_telegram_destino_v1(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_rol text := public._cumpleanios_rol_v1();
  v_accion text := upper(trim(coalesce(p_payload->>'accion', 'GUARDAR')));
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_nombre text := trim(coalesce(p_payload->>'nombre', ''));
  v_chat_id text := trim(coalesce(p_payload->>'chat_id', ''));
  v_alcance text := upper(trim(coalesce(p_payload->>'alcance', '')));
  v_activo boolean := coalesce((p_payload->>'activo')::boolean, true);
  v_permite_confirmar boolean := coalesce((p_payload->>'permite_confirmar_envio')::boolean, false);
  v_diario boolean := coalesce((p_payload->>'recibe_diario')::boolean, true);
  v_semanal boolean := coalesce((p_payload->>'recibe_semanal')::boolean, true);
  v_pendientes boolean := coalesce((p_payload->>'recibe_pendientes_diseno')::boolean, false);
  v_out uuid;
begin
  if v_rol <> 'ADMINISTRADOR' then
    raise exception 'Solo Administración puede gestionar destinos de Telegram.' using errcode = '42501';
  end if;

  if v_accion = 'ELIMINAR' then
    if v_id is null then raise exception 'Falta identificador del destino.'; end if;
    delete from public.cumpleanios_telegram_destinos where id = v_id;
    insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_uid, actor_rol, detalle)
    values ('ELIMINAR_TELEGRAM_DESTINO', 'cumpleanios_telegram_destinos', v_id::text, auth.uid(), v_rol, '{}'::jsonb);
    return jsonb_build_object('ok', true);
  end if;

  if v_alcance = 'COMUNICACION' then
    v_permite_confirmar := false;
  end if;

  if v_chat_id !~ '^-?[0-9]{5,20}$' then
    raise exception 'El Chat ID de Telegram debe ser numérico (puede iniciar con guion para grupos).';
  end if;
  if v_alcance not in ('ADMIN', 'RH', 'CONTROL_ESCOLAR', 'ACADEMICO', 'COMUNICACION', 'DOCENTES') then
    raise exception 'Alcance de Telegram inválido.';
  end if;

  if v_id is null then
    insert into public.cumpleanios_telegram_destinos (
      nombre, chat_id, alcance, activo, permite_confirmar_envio,
      recibe_diario, recibe_semanal, recibe_pendientes_diseno, actualizado_por, actualizado_en
    ) values (
      v_nombre, v_chat_id, v_alcance, v_activo, v_permite_confirmar,
      v_diario, v_semanal, v_pendientes, auth.uid(), now()
    ) returning id into v_out;
  else
    update public.cumpleanios_telegram_destinos
    set nombre = v_nombre, chat_id = v_chat_id, alcance = v_alcance, activo = v_activo,
        permite_confirmar_envio = v_permite_confirmar,
        recibe_diario = v_diario, recibe_semanal = v_semanal,
        recibe_pendientes_diseno = v_pendientes,
        actualizado_por = auth.uid(), actualizado_en = now()
    where id = v_id
    returning id into v_out;
  end if;

  insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_uid, actor_rol, detalle)
  values ('GUARDAR_TELEGRAM_DESTINO', 'cumpleanios_telegram_destinos', v_out::text, auth.uid(), v_rol,
    jsonb_build_object('nombre', v_nombre, 'alcance', v_alcance, 'activo', v_activo, 'permite_confirmar_envio', v_permite_confirmar));

  return jsonb_build_object('ok', true, 'id', v_out);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Actualizar cumpleanios_service_consultar_alcance_v1
--    'DOCENTES' devuelve únicamente persona_origen = 'DOCENTE' (incluye doble
--    función docente + administrativo, excluye alumnos y administrativos puros).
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
-- 4. Actualizar cumpleanios_service_confirmar_envio_telegram_v1
--    Valida estrictamente que persona_origen pertenezca al alcance del chat_id.
-- -----------------------------------------------------------------------------
create or replace function public.cumpleanios_service_confirmar_envio_telegram_v1(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_chat_id text := trim(coalesce(p_payload->>'chat_id', ''));
  v_origen text := upper(trim(coalesce(p_payload->>'persona_origen', '')));
  v_persona_id uuid := nullif(p_payload->>'persona_id', '')::uuid;
  v_anio integer := nullif(p_payload->>'anio', '')::integer;
  v_actor_tg text := left(trim(coalesce(p_payload->>'actor_telegram', 'Telegram')), 120);
  v_msg_id bigint := nullif(p_payload->>'telegram_message_id', '')::bigint;
  v_dest public.cumpleanios_telegram_destinos%rowtype;
  v_alcance text;
  v_rol_simulado text;
  v_origen_permitido boolean := false;
  v_existe boolean := false;
begin
  if v_persona_id is null or v_anio is null or v_anio not between 2020 and 2100 then
    return jsonb_build_object('ok', false, 'error', 'Identificador o año inválido.');
  end if;

  select * into v_dest
  from public.cumpleanios_telegram_destinos
  where chat_id = v_chat_id and activo is true;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Chat no autorizado.');
  end if;

  v_alcance := upper(trim(coalesce(v_dest.alcance, '')));

  if v_alcance = 'COMUNICACION' or not v_dest.permite_confirmar_envio then
    return jsonb_build_object('ok', false, 'error', 'Este chat no tiene permiso para confirmar envíos.');
  end if;

  v_origen_permitido := case v_alcance
    when 'ADMIN' then v_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')
    when 'RH' then v_origen = 'ADMINISTRATIVO'
    when 'CONTROL_ESCOLAR' then v_origen = 'ALUMNO'
    when 'ACADEMICO' then v_origen in ('DOCENTE', 'ALUMNO')
    when 'DOCENTES' then v_origen = 'DOCENTE'
    else false
  end;

  if not v_origen_permitido then
    return jsonb_build_object('ok', false, 'error', 'El perfil de la persona no corresponde al alcance de este grupo.');
  end if;

  v_rol_simulado := case v_alcance
    when 'ADMIN' then 'ADMINISTRADOR'
    when 'RH' then 'COORDINADOR RECURSOS HUMANOS'
    when 'CONTROL_ESCOLAR' then 'COORDINADOR CONTROL ESCOLAR'
    when 'ACADEMICO' then 'COORDINADOR ACADEMICO'
    when 'DOCENTES' then 'COORDINADOR ACADEMICO'
    else null
  end;

  if v_rol_simulado is null then
    return jsonb_build_object('ok', false, 'error', 'Alcance de grupo no reconocido.');
  end if;

  select exists (
    select 1 from public._cumpleanios_poblacion_alcance(v_rol_simulado, v_anio, '28_FEB') p
    where p.persona_origen = v_origen and p.persona_id = v_persona_id
  ) into v_existe;

  if not v_existe then
    return jsonb_build_object('ok', false, 'error', 'La persona no pertenece al alcance de este grupo.');
  end if;

  insert into public.cumpleanios_envios (
    persona_origen, persona_id, anio, estado, canal, enviado_en,
    origen_confirmacion, actor_telegram, telegram_chat_id, telegram_message_id, actualizado_en
  ) values (
    v_origen, v_persona_id, v_anio, 'ENVIADO', 'WHATSAPP', now(),
    'TELEGRAM', v_actor_tg, v_chat_id, v_msg_id, now()
  )
  on conflict (persona_origen, persona_id, anio) do update set
    estado = 'ENVIADO',
    enviado_en = coalesce(public.cumpleanios_envios.enviado_en, now()),
    origen_confirmacion = 'TELEGRAM',
    actor_telegram = v_actor_tg,
    telegram_chat_id = v_chat_id,
    telegram_message_id = coalesce(v_msg_id, public.cumpleanios_envios.telegram_message_id),
    actualizado_en = now();

  insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_telegram, actor_rol, detalle)
  values ('CONFIRMAR_ENVIO_TELEGRAM', 'cumpleanios_envios', v_persona_id::text, v_actor_tg, v_alcance,
    jsonb_build_object('persona_origen', v_origen, 'anio', v_anio, 'chat_id', v_chat_id));

  return jsonb_build_object('ok', true, 'actor_telegram', v_actor_tg);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Reaplicar permisos mínimos de ejecución
-- -----------------------------------------------------------------------------
revoke all on function public.cumpleanios_gestionar_telegram_destino_v1(jsonb) from public, anon;
grant execute on function public.cumpleanios_gestionar_telegram_destino_v1(jsonb) to authenticated;

revoke all on function public.cumpleanios_service_consultar_alcance_v1(text, jsonb) from public, anon, authenticated;
revoke all on function public.cumpleanios_service_confirmar_envio_telegram_v1(jsonb) from public, anon, authenticated;

grant execute on function public.cumpleanios_service_consultar_alcance_v1(text, jsonb) to service_role;
grant execute on function public.cumpleanios_service_confirmar_envio_telegram_v1(jsonb) to service_role;

commit;
