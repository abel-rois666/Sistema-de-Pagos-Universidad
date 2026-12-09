begin;

create table public.documentos_academicos_identificacion (
  codigo uuid primary key references public.documentos_academicos_emitidos(codigo) on delete cascade,
  nombre_completo text not null,
  matricula text,
  licenciatura text not null
);
alter table public.documentos_academicos_identificacion enable row level security;
revoke all on table public.documentos_academicos_identificacion from public, anon, authenticated;

create function public.emitir_documento_academico_publicable(
  p_codigo uuid, p_alumno uuid, p_programa uuid, p_tipo text, p_folio text, p_fecha date, p_identidad jsonb
) returns table (codigo uuid, tipo text, folio text, fecha_expedicion date, vigente boolean)
language plpgsql security definer set search_path = '' as $$
declare
  resultado record;
  identidad public.documentos_academicos_identificacion%rowtype;
  era_legacy boolean;
begin
  if not public.puede_gestionar_expediciones_academicas() then
    raise exception 'Tu cuenta no puede emitir documentos académicos.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_identidad) is distinct from 'object'
    or not (p_identidad ?& array['nombre_completo','matricula','licenciatura']) then
    raise exception 'Faltan los datos para identificar la expedición.';
  end if;

  -- Serializa el chequeo de expediciones antiguas con la confirmación y los reintentos.
  perform 1 from public.archivos_expediciones_academicas a where a.codigo = p_codigo for update;
  era_legacy := exists (select 1 from public.documentos_academicos_emitidos e where e.codigo = p_codigo)
    and not exists (select 1 from public.documentos_academicos_identificacion i where i.codigo = p_codigo);
  if era_legacy then
    raise exception 'La expedición anterior conserva su consulta original. Prepara otra vista previa.';
  end if;

  select e.* into resultado from public.emitir_documento_academico_archivado(
    p_codigo, p_alumno, p_programa, p_tipo, p_folio, p_fecha
  ) e;
  select i.* into identidad from public.documentos_academicos_identificacion i where i.codigo = p_codigo;
  if not found then
    select p_codigo, btrim(a.nombre_completo), nullif(btrim(a.matricula), ''), btrim(c.nombre)
      into identidad
    from public.alumno_programas ap
    join public.alumnos a on a.id = ap.alumno_id
    join public.planes_estudio pe on pe.id = ap.plan_id
    join public.carreras c on c.id = pe.carrera_id
    where ap.id = p_programa and a.id = p_alumno;
  end if;

  if identidad.codigo is null or nullif(identidad.nombre_completo, '') is null
    or nullif(identidad.licenciatura, '') is null
    or identidad.nombre_completo is distinct from btrim(p_identidad ->> 'nombre_completo')
    or identidad.matricula is distinct from nullif(btrim(p_identidad ->> 'matricula'), '')
    or identidad.licenciatura is distinct from btrim(p_identidad ->> 'licenciatura') then
    raise exception 'Los datos del alumno o del programa cambiaron. Vuelve a elegir el expediente antes de emitir.';
  end if;

  insert into public.documentos_academicos_identificacion (codigo, nombre_completo, matricula, licenciatura)
    values (identidad.codigo, identidad.nombre_completo, identidad.matricula, identidad.licenciatura)
    on conflict on constraint documentos_academicos_identificacion_pkey do nothing;
  return query select resultado.codigo, resultado.tipo, resultado.folio, resultado.fecha_expedicion, resultado.vigente;
end;
$$;

create function public.consultar_expedicion_academica_protegida(p_codigo uuid)
returns table (tipo text, folio text, fecha_expedicion date, vigente boolean,
  nombre_completo text, matricula text, licenciatura text)
language sql stable security definer set search_path = '' as $$
  select e.tipo, e.folio, e.fecha_expedicion, e.revocado_en is null,
    i.nombre_completo, i.matricula, i.licenciatura
  from public.documentos_academicos_emitidos e
  left join public.documentos_academicos_identificacion i on i.codigo = e.codigo
  where e.codigo = p_codigo;
$$;

revoke all on function public.emitir_documento_academico_publicable(uuid,uuid,uuid,text,text,date,jsonb) from public, anon, authenticated;
revoke all on function public.consultar_expedicion_academica_protegida(uuid) from public, anon, authenticated;
grant execute on function public.emitir_documento_academico_publicable(uuid,uuid,uuid,text,text,date,jsonb) to authenticated;
grant execute on function public.consultar_expedicion_academica_protegida(uuid) to service_role;

commit;
