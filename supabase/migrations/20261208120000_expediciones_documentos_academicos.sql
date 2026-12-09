-- Registro aditivo de expediciones CUOM. No almacena el PDF ni las calificaciones.
begin;

create table public.documentos_academicos_emitidos (
  codigo uuid primary key,
  alumno_programa_id uuid references public.alumno_programas(id) on delete set null,
  tipo text not null check (tipo in ('ESTANDAR', 'ESPECIAL', 'PERSONALIZADA', 'HISTORIAL_ALUMNO')),
  folio text check (folio is null or char_length(folio) between 1 and 40),
  fecha_expedicion date not null,
  emitido_en timestamptz not null default now(),
  emitido_por uuid not null,
  revocado_en timestamptz,
  revocado_por uuid,
  motivo_revocacion text,
  check ((revocado_en is null and revocado_por is null and motivo_revocacion is null)
      or (revocado_en is not null and revocado_por is not null and motivo_revocacion is not null
          and char_length(motivo_revocacion) between 5 and 500))
);

create index documentos_academicos_programa_expedicion_idx
  on public.documentos_academicos_emitidos (alumno_programa_id, emitido_en desc, codigo);

alter table public.documentos_academicos_emitidos enable row level security;
revoke all on table public.documentos_academicos_emitidos from public, anon, authenticated;

create function public.puede_gestionar_expediciones_academicas()
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.usuarios u where u.auth_id = auth.uid() and u.activo
      and u.rol in ('ADMINISTRADOR','COORDINADOR CONTROL ESCOLAR')
  );
$$;
revoke all on function public.puede_gestionar_expediciones_academicas() from public, anon, authenticated;

create function public.emitir_documento_academico(
  p_codigo uuid, p_alumno uuid, p_programa uuid, p_tipo text, p_folio text, p_fecha date
) returns table (codigo uuid, tipo text, folio text, fecha_expedicion date, vigente boolean)
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  estado text;
  registro public.documentos_academicos_emitidos%rowtype;
  folio_limpio text := nullif(btrim(p_folio), '');
begin
  if actor is null or not public.puede_gestionar_expediciones_academicas() then
    raise exception 'Tu cuenta no puede emitir documentos académicos.' using errcode = '42501';
  end if;
  if p_codigo is null or p_codigo::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or p_tipo is null or p_tipo not in ('ESTANDAR','ESPECIAL','PERSONALIZADA','HISTORIAL_ALUMNO')
    or char_length(folio_limpio) > 40 or p_fecha is null then
    raise exception 'Comprueba el tipo, el identificador y los datos de expedición.';
  end if;
  select upper(btrim(coalesce(ap.estatus,''))) into estado
    from public.alumno_programas ap where ap.id = p_programa and ap.alumno_id = p_alumno;
  if not found then
    raise exception 'El programa no corresponde al alumno.';
  end if;

  select d.* into registro from public.documentos_academicos_emitidos d where d.codigo = p_codigo;
  if not found then
    if p_fecha <> (statement_timestamp() at time zone 'America/Mexico_City')::date then
      raise exception 'La fecha cambió. Genera una vista previa con la fecha actual.';
    end if;
    if (p_tipo <> 'HISTORIAL_ALUMNO' and estado not in ('ACTIVO','CURSANDO','EGRESADO','TITULADO'))
      or (p_tipo = 'ESPECIAL' and estado not in ('ACTIVO','CURSANDO')) then
      raise exception 'El formato elegido no corresponde al estatus del programa.';
    end if;
    insert into public.documentos_academicos_emitidos
      (codigo, alumno_programa_id, tipo, folio, fecha_expedicion, emitido_por)
      values (p_codigo, p_programa, p_tipo, folio_limpio, p_fecha, actor)
      on conflict on constraint documentos_academicos_emitidos_pkey do nothing;
    select d.* into strict registro from public.documentos_academicos_emitidos d where d.codigo = p_codigo;
  end if;

  if registro.alumno_programa_id is distinct from p_programa or registro.tipo is distinct from p_tipo
      or registro.folio is distinct from folio_limpio or registro.fecha_expedicion is distinct from p_fecha
      or registro.emitido_por is distinct from actor then
    raise exception 'El identificador de expedición ya está asociado a otro documento.';
  end if;
  return query select registro.codigo, registro.tipo, registro.folio, registro.fecha_expedicion, registro.revocado_en is null;
end;
$$;

create function public.validar_expedicion_academica(p_codigo uuid)
returns table (tipo text, folio text, fecha_expedicion date, vigente boolean)
language sql stable security definer set search_path = '' as $$
  select d.tipo, d.folio, d.fecha_expedicion, d.revocado_en is null
    from public.documentos_academicos_emitidos d where d.codigo = p_codigo;
$$;

create function public.listar_expediciones_academicas(p_programa uuid, p_pagina integer)
returns table (codigo uuid, tipo text, folio text, fecha_expedicion date, vigente boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.puede_gestionar_expediciones_academicas() then
    raise exception 'Tu cuenta no puede consultar expediciones.' using errcode = '42501';
  end if;
  if p_pagina is null or p_pagina < 1 or p_pagina > 10000 then raise exception 'Página inválida.'; end if;
  return query select d.codigo, d.tipo, d.folio, d.fecha_expedicion, d.revocado_en is null
    from public.documentos_academicos_emitidos d where d.alumno_programa_id = p_programa
    order by d.emitido_en desc, d.codigo limit 11 offset (p_pagina - 1) * 10;
end;
$$;

create function public.revocar_expedicion_academica(p_codigo uuid, p_programa uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  motivo text := nullif(btrim(p_motivo), '');
begin
  if actor is null or not public.puede_gestionar_expediciones_academicas() then
    raise exception 'Tu cuenta no puede revocar expediciones.' using errcode = '42501';
  end if;
  if motivo is null or char_length(motivo) not between 5 and 500 then
    raise exception 'Escribe un motivo de 5 a 500 caracteres.';
  end if;
  update public.documentos_academicos_emitidos d set
    revocado_en = statement_timestamp(), revocado_por = actor, motivo_revocacion = motivo
    where d.codigo = p_codigo and d.alumno_programa_id = p_programa and d.revocado_en is null;
  if not found and not exists (
    select 1 from public.documentos_academicos_emitidos d
    where d.codigo = p_codigo and d.alumno_programa_id = p_programa and d.revocado_en is not null
  ) then
    raise exception 'La expedición no pertenece a este programa.';
  end if;
end;
$$;

revoke all on function public.emitir_documento_academico(uuid,uuid,uuid,text,text,date) from public, anon, authenticated;
revoke all on function public.validar_expedicion_academica(uuid) from public, anon, authenticated;
revoke all on function public.listar_expediciones_academicas(uuid,integer) from public, anon, authenticated;
revoke all on function public.revocar_expedicion_academica(uuid,uuid,text) from public, anon, authenticated;

grant execute on function public.emitir_documento_academico(uuid,uuid,uuid,text,text,date) to authenticated;
grant execute on function public.listar_expediciones_academicas(uuid,integer) to authenticated;
grant execute on function public.revocar_expedicion_academica(uuid,uuid,text) to authenticated;
grant execute on function public.validar_expedicion_academica(uuid) to anon, authenticated;

commit;
