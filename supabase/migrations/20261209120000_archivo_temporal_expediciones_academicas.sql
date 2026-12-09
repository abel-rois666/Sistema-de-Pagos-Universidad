begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expediciones-academicas', 'expediciones-academicas', false, 5242880, array['application/pdf']);

create table public.archivos_expediciones_academicas (
  codigo uuid primary key,
  programa_id uuid not null,
  reservado_por uuid not null,
  vence_en timestamptz not null default (now() + interval '24 hours'),
  archivado_en timestamptz,
  intento_purga_en timestamptz
);

create index archivos_expediciones_vencimiento_idx
  on public.archivos_expediciones_academicas (vence_en, codigo);

alter table public.archivos_expediciones_academicas enable row level security;
revoke all on table public.archivos_expediciones_academicas from public, anon, authenticated;

create function public.reservar_archivo_expedicion(p_codigo uuid, p_programa uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  archivo public.archivos_expediciones_academicas%rowtype;
begin
  if not public.puede_gestionar_expediciones_academicas() then
    raise exception 'Tu cuenta no puede archivar expediciones.' using errcode = '42501';
  end if;
  if p_codigo is null or p_codigo::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or not exists (select 1 from public.alumno_programas where id = p_programa) then
    raise exception 'La expedición o el programa no son válidos.';
  end if;
  insert into public.archivos_expediciones_academicas (codigo, programa_id, reservado_por)
  select p_codigo, p_programa, actor
  where not exists (select 1 from public.documentos_academicos_emitidos where codigo = p_codigo)
  on conflict (codigo) do nothing;
  select a.* into archivo from public.archivos_expediciones_academicas a where a.codigo = p_codigo;
  if archivo.reservado_por is distinct from actor or archivo.programa_id is distinct from p_programa
    or archivo.vence_en <= statement_timestamp() or archivo.intento_purga_en is not null
    or (archivo.archivado_en is null and archivo.vence_en <= statement_timestamp() + interval '3 minutes') then
    raise exception 'La reserva ya no está disponible. Prepara otra vista previa.';
  end if;
  return archivo.archivado_en is not null;
end;
$$;

-- Restrictiva para que una política global de otro módulo no conceda acceso al archivo.
create policy expediciones_academicas_carga_interna
  on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id <> 'expediciones-academicas');

create policy expediciones_academicas_lectura_privada
  on storage.objects as restrictive for select to anon, authenticated
  using (bucket_id <> 'expediciones-academicas');

create policy expediciones_academicas_sin_sobrescritura
  on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id <> 'expediciones-academicas') with check (bucket_id <> 'expediciones-academicas');

create policy expediciones_academicas_borrado_interno
  on storage.objects as restrictive for delete to anon, authenticated
  using (bucket_id <> 'expediciones-academicas');

create function public.emitir_documento_academico_archivado(
  p_codigo uuid, p_alumno uuid, p_programa uuid, p_tipo text, p_folio text, p_fecha date
) returns table (codigo uuid, tipo text, folio text, fecha_expedicion date, vigente boolean)
language plpgsql security definer set search_path = '' as $$
declare
  archivo public.archivos_expediciones_academicas%rowtype;
  emision record;
begin
  if not public.puede_gestionar_expediciones_academicas() then
    raise exception 'Tu cuenta no puede emitir documentos académicos.' using errcode = '42501';
  end if;
  select a.* into archivo from public.archivos_expediciones_academicas a where a.codigo = p_codigo for update;
  if archivo.reservado_por is distinct from auth.uid() or archivo.programa_id is distinct from p_programa
    or archivo.vence_en <= clock_timestamp() or archivo.intento_purga_en is not null then
    raise exception 'La reserva ya no está disponible. Prepara otra vista previa.';
  end if;
  if not exists (select 1 from storage.objects
      where bucket_id = 'expediciones-academicas' and name = p_codigo::text || '.pdf') then
    raise exception 'El PDF todavía no está archivado. Reintenta la expedición.';
  end if;

  select e.* into emision from public.emitir_documento_academico(
    p_codigo, p_alumno, p_programa, p_tipo, p_folio, p_fecha
  ) e;
  if not emision.vigente then
    raise exception 'La expedición ya fue revocada.';
  end if;
  if archivo.archivado_en is null then
    update public.archivos_expediciones_academicas a
      set archivado_en = statement_timestamp(), vence_en = statement_timestamp() + interval '720 hours'
      where a.codigo = p_codigo;
  end if;
  return query select emision.codigo, emision.tipo, emision.folio, emision.fecha_expedicion, emision.vigente;
end;
$$;

create function public.listar_expediciones_con_archivo(p_programa uuid, p_pagina integer)
returns table (codigo uuid, tipo text, folio text, fecha_expedicion date, vigente boolean, archivo_hasta timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
    select d.codigo, d.tipo, d.folio, d.fecha_expedicion, d.vigente, a.vence_en
    from public.listar_expediciones_academicas(p_programa, p_pagina) with ordinality d
    left join public.archivos_expediciones_academicas a on a.codigo = d.codigo and a.archivado_en is not null
      and a.vence_en > statement_timestamp() and a.intento_purga_en is null
    order by d.ordinality;
end;
$$;

create function public.autorizar_reimpresion_expedicion(p_codigo uuid, p_programa uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.puede_gestionar_expediciones_academicas() and exists (
    select 1 from public.archivos_expediciones_academicas a
    join public.documentos_academicos_emitidos d on d.codigo = a.codigo
    where a.codigo = p_codigo and d.alumno_programa_id = p_programa and d.revocado_en is null
      and a.archivado_en is not null and a.vence_en > statement_timestamp() and a.intento_purga_en is null
  );
$$;

create function public.tomar_archivos_expedicion_vencidos()
returns table (codigo uuid) language sql security definer set search_path = '' as $$
  with vencidos as (
    select a.codigo from public.archivos_expediciones_academicas a
    where a.vence_en <= statement_timestamp()
      and (a.intento_purga_en is null or a.intento_purga_en < statement_timestamp() - interval '10 minutes')
    order by a.vence_en, a.codigo limit 500 for update skip locked
  )
  update public.archivos_expediciones_academicas a set intento_purga_en = statement_timestamp()
  from vencidos v where a.codigo = v.codigo returning a.codigo;
$$;

create function public.confirmar_purga_archivos_expedicion(p_codigos uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  cantidad integer;
begin
  delete from public.archivos_expediciones_academicas a
  where a.codigo = any (p_codigos) and a.vence_en <= statement_timestamp() and a.intento_purga_en is not null
    and not exists (select 1 from storage.objects o
      where o.bucket_id = 'expediciones-academicas' and o.name = a.codigo::text || '.pdf');
  get diagnostics cantidad = row_count;
  return cantidad;
end;
$$;

revoke all on function public.reservar_archivo_expedicion(uuid,uuid) from public, anon, authenticated;
revoke all on function public.emitir_documento_academico_archivado(uuid,uuid,uuid,text,text,date) from public, anon, authenticated;
revoke all on function public.listar_expediciones_con_archivo(uuid,integer) from public, anon, authenticated;
revoke all on function public.autorizar_reimpresion_expedicion(uuid,uuid) from public, anon, authenticated;
revoke all on function public.tomar_archivos_expedicion_vencidos() from public, anon, authenticated;
revoke all on function public.confirmar_purga_archivos_expedicion(uuid[]) from public, anon, authenticated;

grant execute on function public.reservar_archivo_expedicion(uuid,uuid) to authenticated;
grant execute on function public.emitir_documento_academico_archivado(uuid,uuid,uuid,text,text,date) to authenticated;
grant execute on function public.listar_expediciones_con_archivo(uuid,integer) to authenticated;
grant execute on function public.autorizar_reimpresion_expedicion(uuid,uuid) to authenticated;
grant execute on function public.tomar_archivos_expedicion_vencidos() to service_role;
grant execute on function public.confirmar_purga_archivos_expedicion(uuid[]) to service_role;

commit;
