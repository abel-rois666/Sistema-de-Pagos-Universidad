-- =============================================================================
-- MIGRACIÓN ADITIVA: Fechas pasadas con signo, ordenamiento recientes primero
--                    y filtro opcional ocultar_pasados en cumpleanios_consultar_v1
-- Fecha: 2026-12-29
-- PREPARADA LOCALMENTE. NO EJECUTADA CONTRA SUPABASE POR ESTE AGENTE.
--
-- No modifica migraciones previas ya aplicadas.
-- Cambios exclusivos sobre public.cumpleanios_consultar_v1(jsonb):
--   1. Lee el filtro opcional p_filtros->>'ocultar_pasados' (default false).
--   2. En horizontes de campaña ('MES', 'TODOS', 'HOY', 'SIN_FECHA'), calcula
--      dias_restantes con signo real respecto al año elegido
--      (fecha_celebracion - v_hoy), evitando mostrar fechas pasadas como
--      si fueran del año siguiente ("En 337 días").
--      En ventanas móviles ('PROXIMOS_7', 'PROXIMOS_15') conserva el cruce
--      diciembre -> enero (anio_objetivo = v_anio + 1).
--   3. Ordena: Hoy y próximos primero (0, 1, 2... ascendente), luego pasados
--      más recientes primero (-1, -2, -3... es decir -b.dias_restantes asc),
--      y finalmente registros sin fecha.
--   4. Conserva intactos v_resumen (ventana móvil), privacidad de
--      STAFF COMUNICACION, v_plantillas, v_destinos, dias_inhabiles,
--      SECURITY DEFINER, SET search_path = pg_catalog, public y privilegios.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Comprobación de prerequisitos
-- -----------------------------------------------------------------------------
do $preflight$
begin
  if to_regprocedure('public.cumpleanios_consultar_v1(jsonb)') is null
     or to_regprocedure('public._cumpleanios_poblacion_alcance(text,integer,text)') is null
     or to_regprocedure('public._cumpleanios_fecha_celebracion(date,integer,text)') is null then
    raise exception 'Faltan objetos prerequisito de Cumpleaños. Ejecuta primero preflight_cumpleanios_fechas_pasadas_y_orden.sql.';
  end if;
end $preflight$;

-- -----------------------------------------------------------------------------
-- 1. Actualizar public.cumpleanios_consultar_v1(jsonb)
-- -----------------------------------------------------------------------------
create or replace function public.cumpleanios_consultar_v1(p_filtros jsonb default '{}'::jsonb)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_rol text := public._cumpleanios_rol_v1();
  v_es_comunicacion boolean := (v_rol = 'STAFF COMUNICACION');
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_cfg public.cumpleanios_configuracion%rowtype;
  v_anio integer := coalesce(nullif(p_filtros->>'anio', '')::integer, extract(year from v_hoy)::integer);
  v_horizonte text := upper(coalesce(nullif(trim(p_filtros->>'horizonte'), ''), 'MES'));
  v_mes integer := nullif(p_filtros->>'mes', '')::integer;
  v_origen text := upper(nullif(trim(p_filtros->>'origen'), ''));
  v_busqueda text := lower(trim(coalesce(p_filtros->>'busqueda', '')));
  v_solo_sin_diseno boolean := coalesce((p_filtros->>'solo_sin_diseno')::boolean, false);
  v_solo_pendiente_envio boolean := coalesce((p_filtros->>'solo_pendiente_envio')::boolean, false);
  v_ocultar_pasados boolean := coalesce((p_filtros->>'ocultar_pasados')::boolean, false);
  v_limite integer := least(greatest(coalesce(nullif(p_filtros->>'limite', '')::integer, 250), 1), 1000);
  v_registros jsonb;
  v_plantillas jsonb;
  v_destinos jsonb := '[]'::jsonb;
  v_resumen jsonb;
begin
  select * into v_cfg from public.cumpleanios_configuracion where id is true;
  if not found then
    v_cfg.regla_29_feb := '28_FEB';
    v_cfg.dias_anticipacion_diseno := 7;
    v_cfg.dias_anticipacion_semana := 7;
    v_cfg.hora_envio_local := '08:00'::time;
    v_cfg.zona_horaria := 'America/Mexico_City';
    v_cfg.activo_alertas_telegram := false;
  end if;

  if v_mes is null then
    v_mes := extract(month from v_hoy)::integer;
  end if;

  with proyectado as (
    select
      p.persona_origen,
      p.persona_id,
      p.referencia_id,
      p.nombre_completo,
      p.subtitulo,
      p.clave,
      p.es_doble_funcion,
      p.fecha_nacimiento,
      p.fecha_fuente,
      case
        when v_horizonte in ('PROXIMOS_7', 'PROXIMOS_15')
             and p.fecha_celebracion is not null
             and p.fecha_celebracion < v_hoy
          then v_anio + 1
        else v_anio
      end as anio_objetivo,
      case
        when v_horizonte in ('PROXIMOS_7', 'PROXIMOS_15')
             and p.fecha_celebracion is not null
             and p.fecha_celebracion < v_hoy
          then public._cumpleanios_fecha_celebracion(p.fecha_nacimiento, v_anio + 1, v_cfg.regla_29_feb)
        else p.fecha_celebracion
      end as fecha_celebracion_obj,
      p.mes_celebracion,
      p.dia_celebracion,
      p.telefono,
      p.email,
      p.curp,
      case
        when p.fecha_celebracion is null then null
        when v_horizonte in ('PROXIMOS_7', 'PROXIMOS_15') and p.fecha_celebracion < v_hoy
          then (public._cumpleanios_fecha_celebracion(p.fecha_nacimiento, v_anio + 1, v_cfg.regla_29_feb) - v_hoy)
        else (p.fecha_celebracion - v_hoy)
      end as dias_restantes
    from public._cumpleanios_poblacion_alcance(v_rol, v_anio, v_cfg.regla_29_feb) p
  ),
  base as (
    select
      p.persona_origen,
      p.persona_id,
      p.referencia_id,
      p.nombre_completo,
      p.subtitulo,
      p.clave,
      p.es_doble_funcion,
      p.fecha_nacimiento,
      p.fecha_fuente,
      p.anio_objetivo,
      p.fecha_celebracion_obj as fecha_celebracion,
      extract(month from p.fecha_celebracion_obj)::integer as mes_celebracion,
      extract(day from p.fecha_celebracion_obj)::integer as dia_celebracion,
      p.telefono,
      p.email,
      p.curp,
      d.id as diseno_id,
      d.drive_file_id,
      d.drive_url_archivo,
      d.drive_enlace_publico,
      coalesce(d.enlace_publico_activo, false) as enlace_publico_activo,
      d.storage_path,
      d.mime_type,
      d.nombre_archivo,
      d.origen_diseno,
      coalesce(d.entregado_anual, false) as entregado_anual,
      d.entregado_en,
      d.notas as diseno_notas,
      e.estado as envio_estado,
      e.fecha_programada as envio_fecha_programada,
      e.enviado_en as envio_enviado_en,
      e.origen_confirmacion as envio_origen_confirmacion,
      e.actor_telegram as envio_actor_telegram,
      e.mensaje_final as envio_mensaje,
      e.notas as envio_notas,
      coalesce(pref.no_felicitar, false) as no_felicitar,
      pref.motivo_no_felicitar,
      (
        select coalesce(jsonb_agg(distinct ev.nombre order by ev.nombre), '[]'::jsonb)
        from public.calendario_eventos ev
        where p.fecha_celebracion_obj is not null
          and ev.suspende_clases is true
          and p.fecha_celebracion_obj between ev.fecha_inicio and ev.fecha_fin
      ) as dias_inhabiles,
      p.dias_restantes
    from proyectado p
    left join public.cumpleanios_disenos d
      on d.persona_origen = p.persona_origen and d.persona_id = p.persona_id and d.anio = p.anio_objetivo
    left join public.cumpleanios_envios e
      on e.persona_origen = p.persona_origen and e.persona_id = p.persona_id and e.anio = p.anio_objetivo
    left join public.cumpleanios_preferencias_persona pref
      on pref.persona_origen = p.persona_origen and pref.persona_id = p.persona_id
  ),
  filtrado as (
    select *
    from base b
    where (v_origen is null or v_origen = 'TODOS' or b.persona_origen = v_origen)
      and (
        v_busqueda = ''
        or lower(b.nombre_completo) like '%' || v_busqueda || '%'
        or lower(b.subtitulo) like '%' || v_busqueda || '%'
        or lower(b.clave) like '%' || v_busqueda || '%'
      )
      and (
        case v_horizonte
          when 'HOY' then b.fecha_celebracion = v_hoy
          when 'PROXIMOS_7' then b.fecha_celebracion is not null and b.dias_restantes between 0 and 7
          when 'PROXIMOS_15' then b.fecha_celebracion is not null and b.dias_restantes between 0 and 15
          when 'MES' then b.mes_celebracion = v_mes
          when 'SIN_FECHA' then b.fecha_fuente = 'SIN_FECHA'
          else true
        end
      )
      and (not v_ocultar_pasados or v_horizonte not in ('MES', 'TODOS') or b.dias_restantes is null or b.dias_restantes >= 0)
      and (not v_solo_sin_diseno or not b.entregado_anual)
      and (not v_solo_pendiente_envio or (not v_es_comunicacion and coalesce(b.envio_estado, 'PENDIENTE') not in ('ENVIADO', 'OMITIDO') and not b.no_felicitar))
    order by
      case
        when b.dias_restantes is null then 2
        when b.dias_restantes >= 0 then 0
        else 1
      end,
      case
        when b.dias_restantes >= 0 then b.dias_restantes
        else -b.dias_restantes
      end,
      b.nombre_completo
    limit v_limite
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'persona_origen', f.persona_origen,
      'persona_id', f.persona_id,
      'referencia_id', f.referencia_id,
      'anio', f.anio_objetivo,
      'nombre_completo', f.nombre_completo,
      'subtitulo', f.subtitulo,
      'clave', f.clave,
      'es_doble_funcion', f.es_doble_funcion,
      'fecha_nacimiento', f.fecha_nacimiento,
      'fecha_fuente', f.fecha_fuente,
      'fecha_celebracion', f.fecha_celebracion,
      'mes_celebracion', f.mes_celebracion,
      'dia_celebracion', f.dia_celebracion,
      'dias_restantes', f.dias_restantes,
      'dias_inhabiles', f.dias_inhabiles,
      -- Prohibición estricta para STAFF COMUNICACION: teléfonos, correo, CURP y envíos siempre NULL
      'telefono', case when v_es_comunicacion then null else f.telefono end,
      'whatsapp_telefono', case when v_es_comunicacion then null else public._cumpleanios_normalizar_tel_mx(f.telefono) end,
      'email', case when v_es_comunicacion then null else f.email end,
      'curp', case when v_es_comunicacion then null else f.curp end,
      'diseno', case when f.diseno_id is null then null else jsonb_build_object(
        'id', f.diseno_id,
        'drive_file_id', f.drive_file_id,
        'drive_url_archivo', f.drive_url_archivo,
        'drive_enlace_publico', f.drive_enlace_publico,
        'enlace_publico_activo', f.enlace_publico_activo,
        'storage_path', f.storage_path,
        'mime_type', f.mime_type,
        'nombre_archivo', f.nombre_archivo,
        'origen_diseno', f.origen_diseno,
        'entregado_anual', f.entregado_anual,
        'entregado_en', f.entregado_en,
        'notas', f.diseno_notas
      ) end,
      'entregado_anual', f.entregado_anual,
      'envio', case when v_es_comunicacion then null else jsonb_build_object(
        'estado', coalesce(f.envio_estado, 'PENDIENTE'),
        'fecha_programada', f.envio_fecha_programada,
        'enviado_en', f.envio_enviado_en,
        'origen_confirmacion', f.envio_origen_confirmacion,
        'actor_telegram', f.envio_actor_telegram,
        'mensaje_final', f.envio_mensaje,
        'notas', f.envio_notas
      ) end,
      'no_felicitar', case when v_es_comunicacion then false else f.no_felicitar end,
      'motivo_no_felicitar', case when v_es_comunicacion then null else f.motivo_no_felicitar end
    )
  ), '[]'::jsonb)
  into v_registros
  from filtrado f;

  select jsonb_build_object(
    'hoy', count(*) filter (where b.fecha_celebracion = v_hoy),
    'proximos_7', count(*) filter (where b.fecha_celebracion is not null and b.dias_restantes between 0 and 7),
    'mes_actual', count(*) filter (where b.mes_celebracion = extract(month from v_hoy)::integer),
    'sin_diseno_7', count(*) filter (where b.fecha_celebracion is not null and b.dias_restantes between 0 and v_cfg.dias_anticipacion_diseno and not coalesce(d.entregado_anual, false)),
    'sin_fecha', count(*) filter (where b.fecha_fuente = 'SIN_FECHA'),
    'enviados_anio', case when v_es_comunicacion then null else count(*) filter (where e.estado = 'ENVIADO') end,
    'pendientes_envio_7', case when v_es_comunicacion then null else count(*) filter (
      where b.fecha_celebracion is not null
        and b.dias_restantes between 0 and 7
        and coalesce(e.estado, 'PENDIENTE') not in ('ENVIADO', 'OMITIDO')
        and not coalesce(pref.no_felicitar, false)
    ) end
  )
  into v_resumen
  from (
    select
      p.*,
      case
        when p.fecha_celebracion is null then null
        when p.fecha_celebracion >= v_hoy then (p.fecha_celebracion - v_hoy)
        else (public._cumpleanios_fecha_celebracion(p.fecha_nacimiento, v_anio + 1, v_cfg.regla_29_feb) - v_hoy)
      end as dias_restantes
    from public._cumpleanios_poblacion_alcance(v_rol, v_anio, v_cfg.regla_29_feb) p
  ) b
  left join public.cumpleanios_disenos d
    on d.persona_origen = b.persona_origen and d.persona_id = b.persona_id and d.anio = v_anio
  left join public.cumpleanios_envios e
    on e.persona_origen = b.persona_origen and e.persona_id = b.persona_id and e.anio = v_anio
  left join public.cumpleanios_preferencias_persona pref
    on pref.persona_origen = b.persona_origen and pref.persona_id = b.persona_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pl.id,
    'perfil', pl.perfil,
    'nombre', pl.nombre,
    'cuerpo_whatsapp', case when v_es_comunicacion then '' else pl.cuerpo_whatsapp end,
    'cuerpo_telegram', case when v_es_comunicacion then '' else pl.cuerpo_telegram end,
    'nota_diseno', pl.nota_diseno,
    'activa', pl.activa,
    'predeterminada', pl.predeterminada
  ) order by pl.perfil, pl.predeterminada desc, pl.nombre), '[]'::jsonb)
  into v_plantillas
  from public.cumpleanios_plantillas pl
  where public._cumpleanios_permitir_origen(v_rol, pl.perfil);

  if v_rol = 'ADMINISTRADOR' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', td.id,
      'nombre', td.nombre,
      'chat_id', td.chat_id,
      'alcance', td.alcance,
      'activo', td.activo,
      'permite_confirmar_envio', td.permite_confirmar_envio,
      'recibe_diario', td.recibe_diario,
      'recibe_semanal', td.recibe_semanal,
      'recibe_pendientes_diseno', td.recibe_pendientes_diseno
    ) order by td.alcance, td.nombre), '[]'::jsonb)
    into v_destinos
    from public.cumpleanios_telegram_destinos td;
  end if;

  return jsonb_build_object(
    'rol', v_rol,
    'fecha_hoy', v_hoy,
    'anio', v_anio,
    'configuracion', jsonb_build_object(
      'regla_29_feb', v_cfg.regla_29_feb,
      'dias_anticipacion_diseno', v_cfg.dias_anticipacion_diseno,
      'dias_anticipacion_semana', v_cfg.dias_anticipacion_semana,
      'hora_envio_local', to_char(v_cfg.hora_envio_local, 'HH24:MI'),
      'zona_horaria', v_cfg.zona_horaria,
      'activo_alertas_telegram', v_cfg.activo_alertas_telegram
    ),
    'resumen', v_resumen,
    'registros', v_registros,
    'plantillas', v_plantillas,
    'telegram_destinos', v_destinos
  );
end $$;

-- -----------------------------------------------------------------------------
-- 2. Reafirmar privilegios exactos
-- -----------------------------------------------------------------------------
revoke all on function public.cumpleanios_consultar_v1(jsonb) from public, anon;
grant execute on function public.cumpleanios_consultar_v1(jsonb) to authenticated;

commit;
