\set ON_ERROR_STOP on
-- Ensayo psql. Requiere una base vacía cuom_911_prueba en PostgreSQL local.
do $$
begin
  if current_database() <> 'cuom_911_prueba'
    or coalesce(host(inet_server_addr()), '') not in ('127.0.0.1', '::1') then
    raise exception 'Este ensayo solo se ejecuta en cuom_911_prueba por loopback';
  end if;
end;
$$;

create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.usuarios (auth_id uuid primary key, rol text not null);
create function public.get_my_rol() returns text language sql stable security definer as $$
  select rol from public.usuarios where auth_id = auth.uid() limit 1
$$;
create table public.alumno_programas (id uuid primary key);
create table public.ciclos_escolares (id uuid primary key);
create table public.inscripciones_ciclo (id uuid primary key);
create table public.inscripciones_academicas (id uuid primary key, calificacion_final numeric);
create function public.ic_autorizado() returns boolean language sql stable as $$
  select public.get_my_rol() in ('ADMINISTRADOR', 'COORDINADOR CONTROL ESCOLAR')
$$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
create table storage.objects (bucket_id text references storage.buckets(id), name text not null);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select string_to_array(name, '/')
$$;
alter table storage.objects enable row level security;
grant usage on schema auth, storage to anon, authenticated;
grant select, insert on storage.objects to anon, authenticated;

\ir ../migrations/20261026100000_expedientes_911.sql
\ir ../migrations/20261026110000_catalogo_oficial_911.sql
\ir ../migrations/20261026120000_corte_personalizado_911.sql
\ir ../migrations/20261027100000_asistente_pertinencia_911.sql
\ir ../migrations/20261027110000_ingreso_historial_lotes_911.sql
\ir ../migrations/20261027133000_fuentes_911_desde_inscripciones.sql
\ir ../migrations/20261220110000_restringir_acceso_estadistica_911.sql

begin;
insert into public.usuarios (auth_id, rol) values
  ('00000000-0000-0000-0000-000000000001', 'ADMINISTRADOR'),
  ('00000000-0000-0000-0000-000000000002', 'COORDINADOR CONTROL ESCOLAR'),
  ('00000000-0000-0000-0000-000000000003', 'COORDINADOR RECURSOS HUMANOS'),
  ('00000000-0000-0000-0000-000000000004', 'COORDINADOR FINANCIERO'),
  ('00000000-0000-0000-0000-000000000005', 'COORDINADOR ACADEMICO'),
  ('00000000-0000-0000-0000-000000000006', 'CAJERO'),
  ('00000000-0000-0000-0000-000000000007', 'DOCENTE');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
insert into public.s911_expedientes (nombre, payload) values ('Expediente ficticio', '{}');
insert into public.s911_complementos (tipo, referencia_id, desde, datos, evidencia)
values ('PERSONAL', 'persona ficticia', '2026-01-01', '{}', 'Ensayo local');
insert into storage.buckets (id, name, public) values ('otro-bucket', 'otro-bucket', false);
insert into storage.objects (bucket_id, name) values
  ('estadistica-911', '00000000-0000-0000-0000-000000000001/personal/prueba.pdf'),
  ('estadistica-911', '00000000-0000-0000-0000-000000000001/academico/prueba.pdf'),
  ('otro-bucket', 'prueba.pdf');
-- Simula una política de Storage compartida para comprobar el alcance del candado.
create policy ensayo_lectura_general on storage.objects for select to anon, authenticated using (true);
create policy ensayo_alta_general on storage.objects for insert to anon, authenticated with check (true);

set local role authenticated;
do $$
declare
  identidad text;
  llamada text;
  fuente jsonb := '{"tipo":"PERSONAL","referencia_id":"ensayo","desde":"2026-01-01","datos":{"directorios":["registro-ficticio"],"funcion_principal":"DOCENTE","sexo":"M","central":false},"evidencia":"ensayo local"}';
begin
  if not public.s911_autorizado() or not public.s911_autorizado(true) then
    raise exception 'Administración debe conservar el acceso';
  end if;
  if (select count(*) from public.s911_expedientes) <> 1
    or (select count(*) from storage.objects where bucket_id = 'estadistica-911') <> 2
    or public.s911_guardar_fuente('complementos', fuente) is null then
    raise exception 'Administración debe poder consultar y guardar fuentes de personal';
  end if;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
  if not public.s911_autorizado() or not public.s911_autorizado(true)
    or (select count(*) from public.s911_expedientes) <> 1
    or not exists (select 1 from public.s911_campos)
    or exists (select 1 from public.s911_complementos where tipo = 'PERSONAL')
    or (select count(*) from storage.objects where bucket_id = 'estadistica-911') <> 1
    or public.s911_personal_agregado('2026-02-01', false) is null then
    raise exception 'Control Escolar debe conservar el acceso académico y agregado';
  end if;
  if public.s911_guardar_fuente('complementos', '{"tipo":"PLANTEL","referencia_id":"ensayo","desde":"2026-01-01","datos":{},"evidencia":"ensayo local"}') is null then
    raise exception 'Control Escolar debe poder guardar fuentes de plantel';
  end if;
  begin
    perform public.s911_guardar_fuente('complementos', fuente);
    raise exception 'Control Escolar no puede guardar fuentes nominales de personal';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects values ('estadistica-911', auth.uid()::text || '/academico/autorizado.pdf');
  begin
    insert into storage.objects values ('estadistica-911', auth.uid()::text || '/personal/restringido.pdf');
    raise exception 'Control Escolar no puede adjuntar evidencia de personal';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects values ('estadistica-911', '00000000-0000-0000-0000-000000000001/academico/ajeno.pdf');
    raise exception 'Control Escolar no puede cargar bajo la identidad de otra cuenta';
  exception when insufficient_privilege then null;
  end;

  foreach identidad in array array[
    '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000006',
    '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000008', ''
  ] loop
    perform set_config('request.jwt.claim.sub', identidad, true);
    if public.s911_autorizado() or public.s911_autorizado(true)
      or exists (select 1 from public.s911_expedientes)
      or exists (select 1 from public.s911_complementos)
      or exists (select 1 from public.s911_campos)
      or exists (select 1 from storage.objects where bucket_id = 'estadistica-911')
      or not exists (select 1 from storage.objects where bucket_id = 'otro-bucket') then
      raise exception 'Visibilidad incorrecta para identidad %', identidad;
    end if;
    begin
      perform public.s911_guardar_fuente('complementos', fuente);
      raise exception 'La escritura directa de fuentes debe quedar bloqueada';
    exception when insufficient_privilege then null;
    end;
    foreach llamada in array array[
      'select public.s911_guardar(null, null, null, null)',
      'select public.s911_transicion(null, null, null, null)',
      'select public.s911_registrar_exportacion(null, null, null, null, null, null)',
      'select public.s911_personal_agregado(null, false)',
      'select public.s911_propuestas_inscripcion(null)',
      'select public.s911_confirmar_inscripciones(null)',
      'select public.s911_candidatos_guiados(null)',
      'select public.s911_inferir_ingreso(null, null)',
      'select public.s911_guardar_lote_inscripciones(null)',
      'select public.ic_acreditar_911(null)'
    ] loop
      begin
        execute llamada;
        raise exception 'La RPC aceptó una identidad denegada';
      exception when others then
        if sqlerrm not like 'Sin permiso%' then raise; end if;
      end;
    end loop;
    begin
      insert into storage.objects values ('estadistica-911', identidad || '/academico/denegado.pdf');
      raise exception 'La carga al bucket debe quedar bloqueada';
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$$;

set local role anon;
do $$
begin
  if has_function_privilege(current_user, 'public.s911_autorizado(boolean)', 'EXECUTE')
    or has_function_privilege(current_user, 'public.s911_guardar_fuente(text,jsonb)', 'EXECUTE')
    or has_table_privilege(current_user, 'public.s911_expedientes', 'SELECT')
    or exists (select 1 from storage.objects where bucket_id = 'estadistica-911')
    or not exists (select 1 from storage.objects where bucket_id = 'otro-bucket') then
    raise exception 'Permisos incorrectos para anon';
  end if;
  begin
    insert into storage.objects values ('estadistica-911', 'anon/academico/denegado.pdf');
    raise exception 'La carga anónima debe quedar bloqueada';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;

select 'OK · administración, control escolar, cinco perfiles excluidos, identidad desconocida, sesión ausente y anon' as resultado;
