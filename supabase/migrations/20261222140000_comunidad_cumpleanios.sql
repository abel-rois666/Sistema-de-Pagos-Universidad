-- =============================================================================
-- MIGRACIÓN ADITIVA: Comunidad Universitaria -> Cumpleaños y felicitaciones
-- Fecha: 2026-12-22
-- PREPARADA LOCALMENTE. NO EJECUTADA CONTRA SUPABASE POR ESTE AGENTE.
--
-- Incluye:
--   1. Rol 'STAFF COMUNICACION' en public.usuarios (usuarios_rol_check).
--   2. Políticas AS RESTRICTIVE para aislar a 'STAFF COMUNICACION' de tablas
--      ajenas al módulo (sin alterar el comportamiento de los demás roles).
--   3. Tablas privadas con RLS activa y acceso directo revocado.
--   4. Funciones helper y RPCs SECURITY DEFINER con SET search_path = pg_catalog, public.
--   5. Funciones exclusivas de service_role para Drive y Bot de Telegram.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Comprobación de prerequisitos
-- -----------------------------------------------------------------------------
do $preflight$
begin
  if to_regclass('public.alumnos') is null
     or to_regclass('public.docentes') is null
     or to_regclass('public.empleados') is null
     or to_regclass('public.personal_personas') is null
     or to_regclass('public.calendario_eventos') is null
     or to_regclass('public.usuarios') is null
     or to_regprocedure('public.get_my_rol()') is null then
    raise exception 'Faltan objetos prerequisito. Ejecuta primero preflight_comunidad_cumpleanios.sql.';
  end if;
end $preflight$;

-- -----------------------------------------------------------------------------
-- 1. Ampliar CHECK de usuarios.rol para incorporar 'STAFF COMUNICACION'
-- -----------------------------------------------------------------------------
do $rol_check$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.usuarios'::regclass
      and a.attname = 'rol'
      and c.contype = 'c'
  loop
    execute format('alter table public.usuarios drop constraint if exists %I', v_conname);
  end loop;

  alter table public.usuarios
    add constraint usuarios_rol_check check (
      rol = any (array[
        'ADMINISTRADOR'::text,
        'COORDINADOR'::text,
        'CAJERO'::text,
        'DOCENTE'::text,
        'COORDINADOR CONTROL ESCOLAR'::text,
        'COORDINADOR FINANCIERO'::text,
        'COORDINADOR RECURSOS HUMANOS'::text,
        'COORDINADOR ACADEMICO'::text,
        'STAFF COMUNICACION'::text
      ])
    );
end $rol_check$;

-- -----------------------------------------------------------------------------
-- 2. Tablas del módulo (privadas, RLS habilitada, acceso directo revocado)
-- -----------------------------------------------------------------------------
create table if not exists public.cumpleanios_configuracion (
  id boolean primary key default true check (id),
  regla_29_feb text not null default '28_FEB' check (regla_29_feb in ('28_FEB', '1_MAR')),
  carpeta_raiz_drive_id text,
  dias_anticipacion_diseno integer not null default 7 check (dias_anticipacion_diseno between 1 and 60),
  dias_anticipacion_semana integer not null default 7 check (dias_anticipacion_semana between 3 and 31),
  hora_envio_local time not null default '08:00',
  zona_horaria text not null default 'America/Mexico_City',
  activo_alertas_telegram boolean not null default false,
  actualizado_por uuid,
  actualizado_en timestamptz not null default now()
);

insert into public.cumpleanios_configuracion (id)
values (true)
on conflict (id) do nothing;

create table if not exists public.cumpleanios_plantillas (
  id uuid primary key default gen_random_uuid(),
  perfil text not null check (perfil in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')),
  nombre text not null check (length(trim(nombre)) between 2 and 120),
  cuerpo_whatsapp text not null check (length(trim(cuerpo_whatsapp)) between 10 and 2000),
  cuerpo_telegram text not null default '' check (length(cuerpo_telegram) <= 1500),
  nota_diseno text not null default '' check (length(nota_diseno) <= 500),
  activa boolean not null default true,
  predeterminada boolean not null default false,
  actualizado_por uuid,
  actualizado_en timestamptz not null default now()
);

create unique index if not exists idx_cumpleanios_plantillas_predeterminada
  on public.cumpleanios_plantillas (perfil)
  where predeterminada is true and activa is true;

insert into public.cumpleanios_plantillas (perfil, nombre, cuerpo_whatsapp, cuerpo_telegram, nota_diseno, activa, predeterminada)
select * from (
  values
    (
      'ALUMNO',
      'Felicitación institucional alumno',
      '¡Feliz cumpleaños, {nombre}! 🎉 De parte de toda la comunidad del Centro Universitario Oriente de México te deseamos un año lleno de salud, éxito y grandes aprendizajes en {subtitulo}. ¡Que pases un excelente día!',
      '🎂 Hoy cumple años el alumno {nombre} ({subtitulo}).',
      'Formato vertical o cuadrado PNG/JPEG/WebP con identidad institucional CUOM.',
      true,
      true
    ),
    (
      'DOCENTE',
      'Felicitación institucional docente',
      '¡Feliz cumpleaños, {nombre}! 🎉 El Centro Universitario Oriente de México le agradece su dedicación y compromiso con la formación de nuestros estudiantes. Le deseamos un excelente día y un año lleno de éxitos.',
      '🎂 Hoy cumple años el docente {nombre}.',
      'Diseño institucional formal para claustro docente.',
      true,
      true
    ),
    (
      'ADMINISTRATIVO',
      'Felicitación institucional administrativo',
      '¡Feliz cumpleaños, {nombre}! 🎉 Todo el equipo del Centro Universitario Oriente de México te desea un día extraordinario, lleno de salud, alegría y éxito en cada proyecto.',
      '🎂 Hoy cumple años {nombre} ({subtitulo}).',
      'Diseño institucional para personal administrativo.',
      true,
      true
    )
) as s(perfil, nombre, cuerpo_whatsapp, cuerpo_telegram, nota_diseno, activa, predeterminada)
where not exists (
  select 1 from public.cumpleanios_plantillas p where p.perfil = s.perfil and p.predeterminada is true
);

create table if not exists public.cumpleanios_disenos (
  id uuid primary key default gen_random_uuid(),
  persona_origen text not null check (persona_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')),
  persona_id uuid not null,
  anio integer not null check (anio between 2020 and 2100),
  drive_file_id text,
  drive_carpeta_id text,
  drive_url_archivo text,
  drive_enlace_publico text,
  drive_permiso_publico_id text,
  enlace_publico_activo boolean not null default false,
  storage_path text,
  mime_type text check (mime_type is null or mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  tamano_bytes integer check (tamano_bytes is null or (tamano_bytes > 0 and tamano_bytes <= 6291456)),
  nombre_archivo text,
  origen_diseno text not null default 'SUBIDA_DIRECTA' check (origen_diseno in ('SUBIDA_DIRECTA', 'DRIVE_PICKER')),
  entregado_anual boolean not null default false,
  entregado_en timestamptz,
  entregado_por uuid,
  notas text,
  subido_por uuid,
  actualizado_en timestamptz not null default now(),
  constraint cumpleanios_disenos_persona_anio_key unique (persona_origen, persona_id, anio)
);

create index if not exists idx_cumpleanios_disenos_anio on public.cumpleanios_disenos (anio, persona_origen);

create table if not exists public.cumpleanios_envios (
  id uuid primary key default gen_random_uuid(),
  persona_origen text not null check (persona_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')),
  persona_id uuid not null,
  anio integer not null check (anio between 2020 and 2100),
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'PROGRAMADO', 'ENVIADO', 'OMITIDO')),
  fecha_programada date,
  mensaje_final text,
  canal text not null default 'WHATSAPP' check (canal in ('WHATSAPP', 'TELEGRAM', 'OTRO')),
  enviado_en timestamptz,
  enviado_por uuid,
  origen_confirmacion text check (origen_confirmacion is null or origen_confirmacion in ('WEB', 'TELEGRAM')),
  actor_telegram text,
  telegram_chat_id text,
  telegram_message_id bigint,
  notas text,
  actualizado_en timestamptz not null default now(),
  constraint cumpleanios_envios_persona_anio_key unique (persona_origen, persona_id, anio)
);

create index if not exists idx_cumpleanios_envios_anio_estado on public.cumpleanios_envios (anio, estado);

create table if not exists public.cumpleanios_preferencias_persona (
  persona_origen text not null check (persona_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')),
  persona_id uuid not null,
  no_felicitar boolean not null default false,
  motivo_no_felicitar text,
  actualizado_por uuid,
  actualizado_en timestamptz not null default now(),
  primary key (persona_origen, persona_id)
);

create table if not exists public.cumpleanios_telegram_destinos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 2 and 120),
  chat_id text not null unique check (chat_id ~ '^-?[0-9]{5,20}$'),
  alcance text not null check (alcance in ('ADMIN', 'RH', 'CONTROL_ESCOLAR', 'ACADEMICO', 'COMUNICACION')),
  activo boolean not null default true,
  permite_confirmar_envio boolean not null default false,
  recibe_diario boolean not null default true,
  recibe_semanal boolean not null default true,
  recibe_pendientes_diseno boolean not null default false,
  actualizado_por uuid,
  actualizado_en timestamptz not null default now(),
  constraint cumpleanios_telegram_comunicacion_sin_confirmacion
    check (alcance <> 'COMUNICACION' or permite_confirmar_envio = false)
);

create table if not exists public.cumpleanios_telegram_bitacora (
  id uuid primary key default gen_random_uuid(),
  destino_id uuid not null references public.cumpleanios_telegram_destinos(id) on delete cascade,
  tipo_aviso text not null check (tipo_aviso in ('DIARIO', 'SEMANAL', 'PENDIENTES_DISENO', 'PRUEBA')),
  fecha_local date not null,
  telegram_message_ids jsonb not null default '[]'::jsonb,
  registros_enviados integer not null default 0,
  estado text not null default 'ENVIADO' check (estado in ('ENVIADO', 'SIN_NOVEDADES', 'ERROR')),
  error text,
  creado_en timestamptz not null default now(),
  constraint cumpleanios_telegram_bitacora_unica unique (destino_id, tipo_aviso, fecha_local)
);

create table if not exists public.cumpleanios_auditoria (
  id uuid primary key default gen_random_uuid(),
  accion text not null,
  entidad text not null,
  entidad_id text,
  actor_uid uuid,
  actor_rol text,
  actor_telegram text,
  detalle jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);

create index if not exists idx_cumpleanios_auditoria_fecha on public.cumpleanios_auditoria (creado_en desc);

-- Habilitar RLS y revocar acceso directo en las 8 tablas
do $rls_cumple$
declare
  v_tabla text;
begin
  foreach v_tabla in array array[
    'cumpleanios_configuracion',
    'cumpleanios_plantillas',
    'cumpleanios_disenos',
    'cumpleanios_envios',
    'cumpleanios_preferencias_persona',
    'cumpleanios_telegram_destinos',
    'cumpleanios_telegram_bitacora',
    'cumpleanios_auditoria'
  ] loop
    execute format('alter table public.%I enable row level security', v_tabla);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabla);
  end loop;
end $rls_cumple$;

-- -----------------------------------------------------------------------------
-- 3. Políticas AS RESTRICTIVE para aislar a 'STAFF COMUNICACION'
--    Solo se agregan en tablas que ya tienen RLS activa y >= 1 política PERMISSIVE
--    para no bloquear jamás a otros roles en tablas sin política permisiva.
-- -----------------------------------------------------------------------------
do $bloqueo_staff$
declare
  v_tabla text;
begin
  for v_tabla in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity is true
      and c.relname not in (
        'usuarios',
        'configuracion_app',
        'cumpleanios_configuracion',
        'cumpleanios_plantillas',
        'cumpleanios_disenos',
        'cumpleanios_envios',
        'cumpleanios_preferencias_persona',
        'cumpleanios_telegram_destinos',
        'cumpleanios_telegram_bitacora',
        'cumpleanios_auditoria'
      )
      and exists (
        select 1
        from pg_policies p
        where p.schemaname = 'public'
          and p.tablename = c.relname
          and p.permissive = 'PERMISSIVE'
      )
  loop
    execute format('drop policy if exists bloqueo_staff_comunicacion_v1 on public.%I', v_tabla);
    execute format(
      'create policy bloqueo_staff_comunicacion_v1 on public.%I as restrictive for all to authenticated '
      || 'using ((select coalesce(public.get_my_rol(), '''') <> ''STAFF COMUNICACION'')) '
      || 'with check ((select coalesce(public.get_my_rol(), '''') <> ''STAFF COMUNICACION''))',
      v_tabla
    );
  end loop;
end $bloqueo_staff$;

-- En public.usuarios, STAFF COMUNICACION únicamente puede leer y actualizar su propia fila
-- (las columnas permitidas para UPDATE ya quedan blindadas por blindar_preferencias_usuario_v1).
drop policy if exists bloqueo_staff_comunicacion_usuarios_sel_v1 on public.usuarios;
create policy bloqueo_staff_comunicacion_usuarios_sel_v1
  on public.usuarios as restrictive for select to authenticated
  using (
    (select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION')
    or auth_id = (select auth.uid())
  );

drop policy if exists bloqueo_staff_comunicacion_usuarios_upd_v1 on public.usuarios;
create policy bloqueo_staff_comunicacion_usuarios_upd_v1
  on public.usuarios as restrictive for update to authenticated
  using (
    (select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION')
    or auth_id = (select auth.uid())
  )
  with check (
    (select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION')
    or auth_id = (select auth.uid())
  );

drop policy if exists bloqueo_staff_comunicacion_usuarios_ins_v1 on public.usuarios;
create policy bloqueo_staff_comunicacion_usuarios_ins_v1
  on public.usuarios as restrictive for insert to authenticated
  with check ((select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION'));

drop policy if exists bloqueo_staff_comunicacion_usuarios_del_v1 on public.usuarios;
create policy bloqueo_staff_comunicacion_usuarios_del_v1
  on public.usuarios as restrictive for delete to authenticated
  using ((select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION'));

-- En public.configuracion_app, STAFF COMUNICACION conserva lectura del título/logo institucional
-- vía configService.getAppConfig(), pero no puede insertar, modificar ni eliminar valores.
drop policy if exists bloqueo_staff_comunicacion_config_ins_v1 on public.configuracion_app;
create policy bloqueo_staff_comunicacion_config_ins_v1
  on public.configuracion_app as restrictive for insert to authenticated
  with check ((select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION'));

drop policy if exists bloqueo_staff_comunicacion_config_upd_v1 on public.configuracion_app;
create policy bloqueo_staff_comunicacion_config_upd_v1
  on public.configuracion_app as restrictive for update to authenticated
  using ((select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION'))
  with check ((select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION'));

drop policy if exists bloqueo_staff_comunicacion_config_del_v1 on public.configuracion_app;
create policy bloqueo_staff_comunicacion_config_del_v1
  on public.configuracion_app as restrictive for delete to authenticated
  using ((select coalesce(public.get_my_rol(), '') <> 'STAFF COMUNICACION'));

-- -----------------------------------------------------------------------------
-- 4. Funciones auxiliares internas
-- -----------------------------------------------------------------------------
create or replace function public._cumpleanios_usuario_activo_v1()
returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.usuarios u
      where u.auth_id = auth.uid()
        and coalesce(u.activo, true) is true
    );
$$;

create or replace function public._cumpleanios_rol_v1()
returns text
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_rol text;
  v_cantidad integer;
begin
  if auth.uid() is null then
    raise exception 'Se requiere una sesión autenticada.' using errcode = '42501';
  end if;
  select count(*), min(u.rol)
    into v_cantidad, v_rol
  from public.usuarios u
  where u.auth_id = auth.uid()
    and coalesce(u.activo, true) is true;

  if v_cantidad <> 1 or v_rol not in (
    'ADMINISTRADOR',
    'COORDINADOR RECURSOS HUMANOS',
    'COORDINADOR CONTROL ESCOLAR',
    'COORDINADOR ACADEMICO',
    'STAFF COMUNICACION'
  ) then
    raise exception 'No tienes permiso para acceder al módulo de cumpleaños.' using errcode = '42501';
  end if;
  return v_rol;
end $$;

create or replace function public._cumpleanios_parse_date(p_texto text)
returns date
language plpgsql immutable set search_path = pg_catalog, public as $$
declare
  v_limpio text := trim(coalesce(p_texto, ''));
begin
  if v_limpio = '' then
    return null;
  end if;
  if v_limpio ~ '^\d{4}-\d{2}-\d{2}' then
    return substring(v_limpio from 1 for 10)::date;
  end if;
  return null;
exception when others then
  return null;
end $$;

create or replace function public._cumpleanios_fecha_curp(p_curp text)
returns date
language plpgsql stable set search_path = pg_catalog, public as $$
declare
  v_curp text := upper(trim(coalesce(p_curp, '')));
  v_aa integer;
  v_mm integer;
  v_dd integer;
  v_anio_actual integer := extract(year from (now() at time zone 'America/Mexico_City'))::integer;
  v_siglo integer;
  v_anio integer;
begin
  if v_curp !~ '^[A-Z]{4}[0-9]{6}[HM][A-Z]{5}[0-9A-Z][0-9]$' then
    return null;
  end if;
  v_aa := substring(v_curp from 5 for 2)::integer;
  v_mm := substring(v_curp from 7 for 2)::integer;
  v_dd := substring(v_curp from 9 for 2)::integer;
  if v_mm < 1 or v_mm > 12 or v_dd < 1 or v_dd > 31 then
    return null;
  end if;
  v_siglo := case when (2000 + v_aa) <= v_anio_actual then 2000 else 1900 end;
  v_anio := v_siglo + v_aa;
  return make_date(v_anio, v_mm, v_dd);
exception when others then
  return null;
end $$;

create or replace function public._cumpleanios_normalizar_tel_mx(p_tel text)
returns text
language sql immutable set search_path = pg_catalog, public as $$
  select case
    when length(d.digitos) = 10 then d.digitos
    when length(d.digitos) = 12 and left(d.digitos, 2) = '52' then right(d.digitos, 10)
    when length(d.digitos) = 13 and left(d.digitos, 3) = '521' then right(d.digitos, 10)
    else null
  end
  from (select regexp_replace(coalesce(p_tel, ''), '[^0-9]', '', 'g') as digitos) d;
$$;

create or replace function public._cumpleanios_fecha_celebracion(
  p_fecha_nac date,
  p_anio integer,
  p_regla_29 text
)
returns date
language plpgsql immutable set search_path = pg_catalog, public as $$
declare
  v_mes integer;
  v_dia integer;
  v_bisiesto boolean;
begin
  if p_fecha_nac is null or p_anio is null then
    return null;
  end if;
  v_mes := extract(month from p_fecha_nac)::integer;
  v_dia := extract(day from p_fecha_nac)::integer;
  if v_mes = 2 and v_dia = 29 then
    v_bisiesto := (p_anio % 4 = 0 and (p_anio % 100 <> 0 or p_anio % 400 = 0));
    if not v_bisiesto then
      return case when p_regla_29 = '1_MAR'
        then make_date(p_anio, 3, 1)
        else make_date(p_anio, 2, 28)
      end;
    end if;
  end if;
  return make_date(p_anio, v_mes, v_dia);
end $$;

create or replace function public._cumpleanios_permitir_origen(p_rol text, p_origen text)
returns boolean
language sql immutable set search_path = pg_catalog, public as $$
  select case p_rol
    when 'ADMINISTRADOR' then p_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')
    when 'STAFF COMUNICACION' then p_origen in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO')
    when 'COORDINADOR RECURSOS HUMANOS' then p_origen = 'ADMINISTRATIVO'
    when 'COORDINADOR CONTROL ESCOLAR' then p_origen = 'ALUMNO'
    when 'COORDINADOR ACADEMICO' then p_origen in ('DOCENTE', 'ALUMNO')
    else false
  end;
$$;

create or replace function public._cumpleanios_poblacion_alcance(
  p_rol text,
  p_anio integer,
  p_regla_29 text
)
returns table (
  persona_origen text,
  persona_id uuid,
  referencia_id uuid,
  nombre_completo text,
  subtitulo text,
  clave text,
  es_doble_funcion boolean,
  fecha_nacimiento date,
  fecha_fuente text,
  fecha_celebracion date,
  mes_celebracion integer,
  dia_celebracion integer,
  telefono text,
  email text,
  curp text
)
language sql stable security definer set search_path = pg_catalog, public as $$
  with alumnos_norm as (
    select
      'ALUMNO'::text as persona_origen,
      a.id as persona_id,
      a.id as referencia_id,
      trim(coalesce(nullif(a.nombre_completo, ''), concat_ws(' ', a.apellido_paterno, a.apellido_materno, a.nombres))) as nombre_completo,
      coalesce(nullif(trim(a.licenciatura), ''), nullif(trim(a.grado_actual), ''), 'Alumno') as subtitulo,
      coalesce(nullif(trim(a.matricula), ''), '') as clave,
      false as es_doble_funcion,
      a.fecha_nacimiento as fecha_directa,
      public._cumpleanios_fecha_curp(a.curp) as fecha_curp,
      coalesce(nullif(trim(a.celular), ''), nullif(trim(a.telefono), '')) as telefono,
      nullif(trim(a.email), '') as email,
      nullif(trim(a.curp), '') as curp
    from public.alumnos a
    where public._cumpleanios_permitir_origen(p_rol, 'ALUMNO')
      and upper(trim(coalesce(a.estatus, ''))) = 'ACTIVO'
  ),
  docentes_norm as (
    select
      'DOCENTE'::text as persona_origen,
      coalesce(d.persona_id, d.id) as persona_id,
      d.id as referencia_id,
      trim(coalesce(
        nullif(pp.datos->>'nombre_completo', ''),
        nullif(d.nombre_completo, ''),
        'Docente'
      )) as nombre_completo,
      case
        when e.id is not null and upper(trim(coalesce(e.estatus, ''))) = 'ACTIVO'
          then coalesce('Docente · ' || nullif(trim(e.puesto), ''), 'Docente y Administrativo')
        else 'Docente'
      end as subtitulo,
      coalesce(nullif(trim(d.clave_legado), ''), '') as clave,
      (e.id is not null and upper(trim(coalesce(e.estatus, ''))) = 'ACTIVO') as es_doble_funcion,
      coalesce(public._cumpleanios_parse_date(pp.datos->>'fecha_nacimiento'), e.fecha_nacimiento) as fecha_directa,
      public._cumpleanios_fecha_curp(
        coalesce(nullif(trim(pp.datos->>'curp'), ''), nullif(trim(d.curp), ''), nullif(trim(e.curp), ''))
      ) as fecha_curp,
      coalesce(nullif(trim(pp.datos->>'telefono'), ''), nullif(trim(e.telefono), '')) as telefono,
      coalesce(nullif(trim(pp.datos->>'email'), ''), nullif(trim(d.email), '')) as email,
      coalesce(nullif(trim(pp.datos->>'curp'), ''), nullif(trim(d.curp), ''), nullif(trim(e.curp), '')) as curp
    from public.docentes d
    left join public.personal_personas pp on pp.id = d.persona_id
    left join public.empleados e on d.persona_id is not null and e.persona_id = d.persona_id
    where public._cumpleanios_permitir_origen(p_rol, 'DOCENTE')
      and upper(trim(coalesce(d.estatus, ''))) = 'ACTIVO'
  ),
  admin_norm as (
    select
      'ADMINISTRATIVO'::text as persona_origen,
      coalesce(e.persona_id, e.id) as persona_id,
      e.id as referencia_id,
      trim(coalesce(
        nullif(pp.datos->>'nombre_completo', ''),
        nullif(concat_ws(' ', nullif(e.apellido_paterno, ''), nullif(e.apellido_materno, ''), nullif(e.nombres, '')), ''),
        'Personal administrativo'
      )) as nombre_completo,
      coalesce(nullif(trim(e.puesto), ''), nullif(trim(e.departamento), ''), 'Administrativo') as subtitulo,
      coalesce(nullif(trim(e.departamento), ''), '') as clave,
      false as es_doble_funcion,
      coalesce(e.fecha_nacimiento, public._cumpleanios_parse_date(pp.datos->>'fecha_nacimiento')) as fecha_directa,
      public._cumpleanios_fecha_curp(
        coalesce(nullif(trim(e.curp), ''), nullif(trim(pp.datos->>'curp'), ''))
      ) as fecha_curp,
      coalesce(nullif(trim(pp.datos->>'telefono'), ''), nullif(trim(e.telefono), '')) as telefono,
      nullif(trim(pp.datos->>'email'), '') as email,
      coalesce(nullif(trim(e.curp), ''), nullif(trim(pp.datos->>'curp'), '')) as curp
    from public.empleados e
    left join public.personal_personas pp on pp.id = e.persona_id
    where public._cumpleanios_permitir_origen(p_rol, 'ADMINISTRATIVO')
      and upper(trim(coalesce(e.estatus, ''))) = 'ACTIVO'
      and not exists (
        select 1
        from public.docentes d2
        where d2.persona_id is not null
          and d2.persona_id = e.persona_id
          and upper(trim(coalesce(d2.estatus, ''))) = 'ACTIVO'
      )
  ),
  unificado as (
    select * from alumnos_norm
    union all
    select * from docentes_norm
    union all
    select * from admin_norm
  )
  select
    u.persona_origen,
    u.persona_id,
    u.referencia_id,
    u.nombre_completo,
    u.subtitulo,
    u.clave,
    u.es_doble_funcion,
    coalesce(u.fecha_directa, u.fecha_curp) as fecha_nacimiento,
    case
      when u.fecha_directa is not null then 'REGISTRO'
      when u.fecha_curp is not null then 'CURP'
      else 'SIN_FECHA'
    end as fecha_fuente,
    public._cumpleanios_fecha_celebracion(coalesce(u.fecha_directa, u.fecha_curp), p_anio, p_regla_29) as fecha_celebracion,
    extract(month from public._cumpleanios_fecha_celebracion(coalesce(u.fecha_directa, u.fecha_curp), p_anio, p_regla_29))::integer as mes_celebracion,
    extract(day from public._cumpleanios_fecha_celebracion(coalesce(u.fecha_directa, u.fecha_curp), p_anio, p_regla_29))::integer as dia_celebracion,
    u.telefono,
    u.email,
    u.curp
  from unificado u;
$$;

-- -----------------------------------------------------------------------------
-- 5. RPCs públicas para usuarios autenticados (SECURITY DEFINER)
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
        when p.fecha_celebracion >= v_hoy then (p.fecha_celebracion - v_hoy)
        else (public._cumpleanios_fecha_celebracion(p.fecha_nacimiento, v_anio + 1, v_cfg.regla_29_feb) - v_hoy)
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
      and (not v_solo_sin_diseno or not b.entregado_anual)
      and (not v_solo_pendiente_envio or (not v_es_comunicacion and coalesce(b.envio_estado, 'PENDIENTE') not in ('ENVIADO', 'OMITIDO') and not b.no_felicitar))
    order by
      case when b.fecha_celebracion is null then 1 else 0 end,
      coalesce(b.dias_restantes, 9999),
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

create or replace function public.cumpleanios_resumen_inicio_v1(p_anio integer default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_rol text := public._cumpleanios_rol_v1();
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_anio integer := coalesce(p_anio, extract(year from v_hoy)::integer);
  v_regla text := '28_FEB';
  v_dias_diseno integer := 7;
  v_hoy_count integer;
  v_proximos_7 integer;
  v_sin_diseno_7 integer;
begin
  select coalesce(regla_29_feb, '28_FEB'), coalesce(dias_anticipacion_diseno, 7)
    into v_regla, v_dias_diseno
  from public.cumpleanios_configuracion
  where id is true;

  select
    count(*) filter (where b.fecha_celebracion = v_hoy),
    count(*) filter (where b.fecha_celebracion is not null and b.dias_restantes between 0 and 7),
    count(*) filter (where b.fecha_celebracion is not null and b.dias_restantes between 0 and v_dias_diseno and not coalesce(d.entregado_anual, false))
  into v_hoy_count, v_proximos_7, v_sin_diseno_7
  from (
    select
      p.*,
      case
        when p.fecha_celebracion is null then null
        when p.fecha_celebracion >= v_hoy then (p.fecha_celebracion - v_hoy)
        else (public._cumpleanios_fecha_celebracion(p.fecha_nacimiento, v_anio + 1, v_regla) - v_hoy)
      end as dias_restantes
    from public._cumpleanios_poblacion_alcance(v_rol, v_anio, v_regla) p
  ) b
  left join public.cumpleanios_disenos d
    on d.persona_origen = b.persona_origen and d.persona_id = b.persona_id and d.anio = v_anio;

  return jsonb_build_object(
    'fecha_hoy', v_hoy,
    'anio', v_anio,
    'hoy', coalesce(v_hoy_count, 0),
    'proximos_7', coalesce(v_proximos_7, 0),
    'sin_diseno_7', coalesce(v_sin_diseno_7, 0)
  );
end $$;

create or replace function public.cumpleanios_guardar_envio_v1(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_rol text := public._cumpleanios_rol_v1();
  v_origen text := upper(trim(coalesce(p_payload->>'persona_origen', '')));
  v_persona_id uuid := nullif(p_payload->>'persona_id', '')::uuid;
  v_anio integer := nullif(p_payload->>'anio', '')::integer;
  v_estado text := upper(trim(coalesce(p_payload->>'estado', 'ENVIADO')));
  v_fecha_prog date := public._cumpleanios_parse_date(p_payload->>'fecha_programada');
  v_mensaje text := nullif(trim(coalesce(p_payload->>'mensaje_final', '')), '');
  v_canal text := upper(trim(coalesce(p_payload->>'canal', 'WHATSAPP')));
  v_notas text := nullif(trim(coalesce(p_payload->>'notas', '')), '');
  v_existe boolean;
  v_no_felicitar boolean := false;
  v_fila public.cumpleanios_envios%rowtype;
begin
  if v_rol = 'STAFF COMUNICACION' then
    raise exception 'El perfil de Comunicación no tiene permiso para gestionar envíos.' using errcode = '42501';
  end if;
  if not public._cumpleanios_permitir_origen(v_rol, v_origen) then
    raise exception 'La persona está fuera del alcance de tu perfil.' using errcode = '42501';
  end if;
  if v_persona_id is null or v_anio is null or v_anio not between 2020 and 2100 then
    raise exception 'Identificador o año inválido.';
  end if;
  if v_estado not in ('PENDIENTE', 'PROGRAMADO', 'ENVIADO', 'OMITIDO') then
    raise exception 'Estado de envío no válido.';
  end if;
  if v_canal not in ('WHATSAPP', 'TELEGRAM', 'OTRO') then
    raise exception 'Canal de envío no válido.';
  end if;

  select exists (
    select 1
    from public._cumpleanios_poblacion_alcance(v_rol, v_anio, '28_FEB') p
    where p.persona_origen = v_origen and p.persona_id = v_persona_id
  ) into v_existe;

  if not v_existe then
    raise exception 'La persona ya no se encuentra activa o está fuera de tu alcance.';
  end if;

  select coalesce(no_felicitar, false) into v_no_felicitar
  from public.cumpleanios_preferencias_persona
  where persona_origen = v_origen and persona_id = v_persona_id;

  if v_no_felicitar and v_estado in ('PROGRAMADO', 'ENVIADO') then
    raise exception 'Esta persona tiene marcada la preferencia de no recibir felicitaciones.';
  end if;

  insert into public.cumpleanios_envios (
    persona_origen, persona_id, anio, estado, fecha_programada, mensaje_final, canal,
    enviado_en, enviado_por, origen_confirmacion, actor_telegram, notas, actualizado_en
  ) values (
    v_origen, v_persona_id, v_anio, v_estado, v_fecha_prog, v_mensaje, v_canal,
    case when v_estado = 'ENVIADO' then now() else null end,
    auth.uid(),
    case when v_estado = 'ENVIADO' then 'WEB' else null end,
    null,
    v_notas,
    now()
  )
  on conflict (persona_origen, persona_id, anio) do update set
    estado = excluded.estado,
    fecha_programada = excluded.fecha_programada,
    mensaje_final = coalesce(excluded.mensaje_final, public.cumpleanios_envios.mensaje_final),
    canal = excluded.canal,
    enviado_en = case when excluded.estado = 'ENVIADO' then coalesce(public.cumpleanios_envios.enviado_en, now()) else null end,
    enviado_por = auth.uid(),
    origen_confirmacion = case when excluded.estado = 'ENVIADO' then 'WEB' else null end,
    actor_telegram = case when excluded.estado = 'ENVIADO' then public.cumpleanios_envios.actor_telegram else null end,
    notas = excluded.notas,
    actualizado_en = now()
  returning * into v_fila;

  insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_uid, actor_rol, detalle)
  values (
    'GUARDAR_ENVIO',
    'cumpleanios_envios',
    v_fila.id::text,
    auth.uid(),
    v_rol,
    jsonb_build_object('persona_origen', v_origen, 'persona_id', v_persona_id, 'anio', v_anio, 'estado', v_estado, 'canal', v_canal)
  );

  return jsonb_build_object(
    'id', v_fila.id,
    'estado', v_fila.estado,
    'fecha_programada', v_fila.fecha_programada,
    'enviado_en', v_fila.enviado_en,
    'origen_confirmacion', v_fila.origen_confirmacion,
    'telegram_chat_id', v_fila.telegram_chat_id,
    'telegram_message_id', v_fila.telegram_message_id
  );
end $$;

create or replace function public.cumpleanios_actualizar_preferencia_persona_v1(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_rol text := public._cumpleanios_rol_v1();
  v_origen text := upper(trim(coalesce(p_payload->>'persona_origen', '')));
  v_persona_id uuid := nullif(p_payload->>'persona_id', '')::uuid;
  v_no_felicitar boolean := coalesce((p_payload->>'no_felicitar')::boolean, false);
  v_motivo text := nullif(trim(coalesce(p_payload->>'motivo_no_felicitar', '')), '');
begin
  if v_rol = 'STAFF COMUNICACION' then
    raise exception 'Comunicación no puede modificar preferencias de felicitación.' using errcode = '42501';
  end if;
  if not public._cumpleanios_permitir_origen(v_rol, v_origen) or v_persona_id is null then
    raise exception 'Persona fuera de alcance o identificador inválido.' using errcode = '42501';
  end if;

  insert into public.cumpleanios_preferencias_persona (
    persona_origen, persona_id, no_felicitar, motivo_no_felicitar, actualizado_por, actualizado_en
  ) values (
    v_origen, v_persona_id, v_no_felicitar, v_motivo, auth.uid(), now()
  )
  on conflict (persona_origen, persona_id) do update set
    no_felicitar = excluded.no_felicitar,
    motivo_no_felicitar = excluded.motivo_no_felicitar,
    actualizado_por = auth.uid(),
    actualizado_en = now();

  insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_uid, actor_rol, detalle)
  values (
    'PREFERENCIA_PERSONA',
    'cumpleanios_preferencias_persona',
    v_persona_id::text,
    auth.uid(),
    v_rol,
    jsonb_build_object('persona_origen', v_origen, 'no_felicitar', v_no_felicitar)
  );

  return jsonb_build_object('ok', true, 'no_felicitar', v_no_felicitar);
end $$;

create or replace function public.cumpleanios_guardar_plantilla_v1(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_rol text := public._cumpleanios_rol_v1();
  v_es_comunicacion boolean := (v_rol = 'STAFF COMUNICACION');
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_perfil text := upper(trim(coalesce(p_payload->>'perfil', '')));
  v_nombre text := trim(coalesce(p_payload->>'nombre', ''));
  v_whatsapp text := trim(coalesce(p_payload->>'cuerpo_whatsapp', ''));
  v_telegram text := trim(coalesce(p_payload->>'cuerpo_telegram', ''));
  v_nota_diseno text := trim(coalesce(p_payload->>'nota_diseno', ''));
  v_activa boolean := coalesce((p_payload->>'activa')::boolean, true);
  v_predeterminada boolean := coalesce((p_payload->>'predeterminada')::boolean, false);
  v_out uuid;
begin
  if v_rol not in ('ADMINISTRADOR', 'STAFF COMUNICACION') then
    raise exception 'Solo Administración o Comunicación pueden editar plantillas.' using errcode = '42501';
  end if;
  if v_perfil not in ('ALUMNO', 'DOCENTE', 'ADMINISTRATIVO') then
    raise exception 'Perfil de plantilla inválido.';
  end if;
  if length(v_nombre) not between 2 and 120 then
    raise exception 'El nombre de la plantilla debe tener entre 2 y 120 caracteres.';
  end if;

  if v_es_comunicacion then
    -- Comunicación únicamente edita la nota de diseño (no textos de WhatsApp/Telegram)
    if v_id is null then
      raise exception 'Comunicación solo puede actualizar notas de diseño en plantillas existentes.' using errcode = '42501';
    end if;
    update public.cumpleanios_plantillas
    set nota_diseno = left(v_nota_diseno, 500),
        actualizado_por = auth.uid(),
        actualizado_en = now()
    where id = v_id
    returning id into v_out;
    if v_out is null then
      raise exception 'Plantilla no encontrada.';
    end if;
  else
    if length(v_whatsapp) not between 10 and 2000 then
      raise exception 'El mensaje de WhatsApp debe tener entre 10 y 2000 caracteres.';
    end if;
    if v_predeterminada and v_activa then
      update public.cumpleanios_plantillas
      set predeterminada = false
      where perfil = v_perfil and predeterminada is true and (v_id is null or id <> v_id);
    end if;
    if v_id is null then
      insert into public.cumpleanios_plantillas (perfil, nombre, cuerpo_whatsapp, cuerpo_telegram, nota_diseno, activa, predeterminada, actualizado_por, actualizado_en)
      values (v_perfil, v_nombre, v_whatsapp, left(v_telegram, 1500), left(v_nota_diseno, 500), v_activa, v_predeterminada, auth.uid(), now())
      returning id into v_out;
    else
      update public.cumpleanios_plantillas
      set perfil = v_perfil, nombre = v_nombre, cuerpo_whatsapp = v_whatsapp,
          cuerpo_telegram = left(v_telegram, 1500), nota_diseno = left(v_nota_diseno, 500),
          activa = v_activa, predeterminada = v_predeterminada,
          actualizado_por = auth.uid(), actualizado_en = now()
      where id = v_id
      returning id into v_out;
    end if;
  end if;

  insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_uid, actor_rol, detalle)
  values ('GUARDAR_PLANTILLA', 'cumpleanios_plantillas', v_out::text, auth.uid(), v_rol, jsonb_build_object('perfil', v_perfil, 'nombre', v_nombre));

  return jsonb_build_object('ok', true, 'id', v_out);
end $$;

create or replace function public.cumpleanios_guardar_configuracion_v1(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_rol text := public._cumpleanios_rol_v1();
  v_regla text := upper(trim(coalesce(p_payload->>'regla_29_feb', '28_FEB')));
  v_dias_diseno integer := coalesce(nullif(p_payload->>'dias_anticipacion_diseno', '')::integer, 7);
  v_dias_semana integer := coalesce(nullif(p_payload->>'dias_anticipacion_semana', '')::integer, 7);
  v_hora time := coalesce(nullif(p_payload->>'hora_envio_local', '')::time, '08:00'::time);
  v_activo_tg boolean := coalesce((p_payload->>'activo_alertas_telegram')::boolean, false);
begin
  if v_rol <> 'ADMINISTRADOR' then
    raise exception 'Solo Administración puede modificar la configuración del módulo.' using errcode = '42501';
  end if;
  if v_regla not in ('28_FEB', '1_MAR') then
    raise exception 'Regla del 29 de febrero no válida.';
  end if;
  if v_dias_diseno not between 1 and 60 or v_dias_semana not between 3 and 31 then
    raise exception 'Los días de anticipación están fuera de rango.';
  end if;

  insert into public.cumpleanios_configuracion (
    id, regla_29_feb, dias_anticipacion_diseno, dias_anticipacion_semana,
    hora_envio_local, activo_alertas_telegram, actualizado_por, actualizado_en
  ) values (
    true, v_regla, v_dias_diseno, v_dias_semana, v_hora, v_activo_tg, auth.uid(), now()
  )
  on conflict (id) do update set
    regla_29_feb = excluded.regla_29_feb,
    dias_anticipacion_diseno = excluded.dias_anticipacion_diseno,
    dias_anticipacion_semana = excluded.dias_anticipacion_semana,
    hora_envio_local = excluded.hora_envio_local,
    activo_alertas_telegram = excluded.activo_alertas_telegram,
    actualizado_por = auth.uid(),
    actualizado_en = now();

  insert into public.cumpleanios_auditoria (accion, entidad, entidad_id, actor_uid, actor_rol, detalle)
  values ('GUARDAR_CONFIG', 'cumpleanios_configuracion', 'true', auth.uid(), v_rol, p_payload);

  return jsonb_build_object('ok', true);
end $$;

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
  if v_alcance not in ('ADMIN', 'RH', 'CONTROL_ESCOLAR', 'ACADEMICO', 'COMUNICACION') then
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
-- 6. Funciones exclusivas de service_role (Edge Functions: Drive y Telegram)
-- -----------------------------------------------------------------------------
create or replace function public.cumpleanios_service_consultar_alcance_v1(
  p_alcance text,
  p_filtros jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_rol_simulado text;
  v_es_comunicacion boolean;
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_cfg public.cumpleanios_configuracion%rowtype;
  v_anio integer := coalesce(nullif(p_filtros->>'anio', '')::integer, extract(year from v_hoy)::integer);
  v_tipo text := upper(coalesce(nullif(trim(p_filtros->>'tipo'), ''), 'HOY'));
  v_filas jsonb;
begin
  v_rol_simulado := case upper(trim(coalesce(p_alcance, '')))
    when 'ADMIN' then 'ADMINISTRADOR'
    when 'RH' then 'COORDINADOR RECURSOS HUMANOS'
    when 'CONTROL_ESCOLAR' then 'COORDINADOR CONTROL ESCOLAR'
    when 'ACADEMICO' then 'COORDINADOR ACADEMICO'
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
    and (
      case v_tipo
        when 'HOY' then b.fecha_celebracion = v_hoy
        when 'SEMANA' then b.fecha_celebracion is not null and b.dias_restantes between 0 and v_cfg.dias_anticipacion_semana
        when 'PENDIENTES' then b.fecha_celebracion is not null and b.dias_restantes between 0 and v_cfg.dias_anticipacion_diseno and not coalesce(d.entregado_anual, false)
        else false
      end
    );

  return jsonb_build_object('fecha_hoy', v_hoy, 'anio', v_anio, 'alcance', p_alcance, 'registros', v_filas);
end $$;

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
  v_rol_simulado text;
  v_existe boolean;
begin
  select * into v_dest
  from public.cumpleanios_telegram_destinos
  where chat_id = v_chat_id and activo is true;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Chat no autorizado.');
  end if;
  if v_dest.alcance = 'COMUNICACION' or not v_dest.permite_confirmar_envio then
    return jsonb_build_object('ok', false, 'error', 'Este chat no tiene permiso para confirmar envíos.');
  end if;

  v_rol_simulado := case v_dest.alcance
    when 'ADMIN' then 'ADMINISTRADOR'
    when 'RH' then 'COORDINADOR RECURSOS HUMANOS'
    when 'CONTROL_ESCOLAR' then 'COORDINADOR CONTROL ESCOLAR'
    when 'ACADEMICO' then 'COORDINADOR ACADEMICO'
  end;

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
  values ('CONFIRMAR_ENVIO_TELEGRAM', 'cumpleanios_envios', v_persona_id::text, v_actor_tg, v_dest.alcance,
    jsonb_build_object('persona_origen', v_origen, 'anio', v_anio, 'chat_id', v_chat_id));

  return jsonb_build_object('ok', true, 'actor_telegram', v_actor_tg);
end $$;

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
    storage_path = coalesce(nullif(p_payload->>'storage_path', ''), public.cumpleanios_disenos.storage_path),
    mime_type = coalesce(nullif(p_payload->>'mime_type', ''), public.cumpleanios_disenos.mime_type),
    tamano_bytes = coalesce(nullif(p_payload->>'tamano_bytes', '')::integer, public.cumpleanios_disenos.tamano_bytes),
    nombre_archivo = coalesce(nullif(p_payload->>'nombre_archivo', ''), public.cumpleanios_disenos.nombre_archivo),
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
-- 7. Permisos de ejecución (privilegios mínimos)
-- -----------------------------------------------------------------------------
revoke all on function public._cumpleanios_usuario_activo_v1() from public, anon, authenticated;
revoke all on function public._cumpleanios_rol_v1() from public, anon, authenticated;
revoke all on function public._cumpleanios_parse_date(text) from public, anon, authenticated;
revoke all on function public._cumpleanios_fecha_curp(text) from public, anon, authenticated;
revoke all on function public._cumpleanios_normalizar_tel_mx(text) from public, anon, authenticated;
revoke all on function public._cumpleanios_fecha_celebracion(date, integer, text) from public, anon, authenticated;
revoke all on function public._cumpleanios_permitir_origen(text, text) from public, anon, authenticated;
revoke all on function public._cumpleanios_poblacion_alcance(text, integer, text) from public, anon, authenticated;

revoke all on function public.cumpleanios_consultar_v1(jsonb) from public, anon;
revoke all on function public.cumpleanios_resumen_inicio_v1(integer) from public, anon;
revoke all on function public.cumpleanios_guardar_envio_v1(jsonb) from public, anon;
revoke all on function public.cumpleanios_actualizar_preferencia_persona_v1(jsonb) from public, anon;
revoke all on function public.cumpleanios_guardar_plantilla_v1(jsonb) from public, anon;
revoke all on function public.cumpleanios_guardar_configuracion_v1(jsonb) from public, anon;
revoke all on function public.cumpleanios_gestionar_telegram_destino_v1(jsonb) from public, anon;

grant execute on function public.cumpleanios_consultar_v1(jsonb) to authenticated;
grant execute on function public.cumpleanios_resumen_inicio_v1(integer) to authenticated;
grant execute on function public.cumpleanios_guardar_envio_v1(jsonb) to authenticated;
grant execute on function public.cumpleanios_actualizar_preferencia_persona_v1(jsonb) to authenticated;
grant execute on function public.cumpleanios_guardar_plantilla_v1(jsonb) to authenticated;
grant execute on function public.cumpleanios_guardar_configuracion_v1(jsonb) to authenticated;
grant execute on function public.cumpleanios_gestionar_telegram_destino_v1(jsonb) to authenticated;

revoke all on function public.cumpleanios_service_consultar_alcance_v1(text, jsonb) from public, anon, authenticated;
revoke all on function public.cumpleanios_service_confirmar_envio_telegram_v1(jsonb) from public, anon, authenticated;
revoke all on function public.cumpleanios_service_registrar_diseno_v1(jsonb) from public, anon, authenticated;

grant execute on function public.cumpleanios_service_consultar_alcance_v1(text, jsonb) to service_role;
grant execute on function public.cumpleanios_service_confirmar_envio_telegram_v1(jsonb) to service_role;
grant execute on function public.cumpleanios_service_registrar_diseno_v1(jsonb) to service_role;

commit;
