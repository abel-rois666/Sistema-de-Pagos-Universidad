-- Restringe el acceso al módulo instalado. Conserva expedientes, fuentes y evidencias.
begin;

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'estadistica-911' and not public) then
    raise exception 'Se requiere el bucket privado estadistica-911 instalado';
  end if;
end;
$$;

-- Conserva la firma que usan las políticas, las RPC y la acreditación desde Inscripciones.
create or replace function public.s911_autorizado(p_academico boolean default false)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce(public.get_my_rol() in ('ADMINISTRADOR', 'COORDINADOR CONTROL ESCOLAR'), false);
$$;
revoke execute on function public.s911_autorizado(boolean) from public, anon;
grant execute on function public.s911_autorizado(boolean) to authenticated;

-- El detalle nominal de personal continúa reservado a Administración.
alter policy lectura on public.s911_complementos to authenticated
using (
  (select public.s911_autorizado())
  and (tipo <> 'PERSONAL' or (select public.get_my_rol()) = 'ADMINISTRADOR')
);

create or replace function public.s911_guardar_fuente(p_tabla text,p_fila jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare resultado uuid;
begin
 if not public.s911_autorizado(true) then
  raise exception 'Sin permiso para fuentes de Estadística 911' using errcode = '42501';
 end if;
 if p_tabla='complementos' and p_fila->>'tipo'='PERSONAL' and public.get_my_rol() is distinct from 'ADMINISTRADOR' then raise exception 'Datos de personal restringidos a Administración' using errcode = '42501';end if;
 if p_tabla='complementos' and p_fila->>'tipo'='PERSONAL' then
  if jsonb_typeof(p_fila#>'{datos,directorios}') is distinct from 'array' or jsonb_array_length(p_fila#>'{datos,directorios}')<1 then raise exception 'Relaciona un registro del directorio laboral';end if;
  if coalesce(p_fila#>>'{datos,funcion_principal}','') not in('DIRECTIVO','DOCENTE','DOCENTE_INVESTIGADOR','INVESTIGADOR','AUXILIAR_INVESTIGADOR','ADMINISTRATIVO','OTRO') or coalesce(p_fila#>>'{datos,sexo}','') not in('H','M') or jsonb_typeof(p_fila#>'{datos,central}') is distinct from 'boolean' then raise exception 'Datos de personal sin confirmar';end if;
 end if;
 if p_tabla='complementos' and p_fila->>'tipo'='ALUMNO' then
  if exists(select 1 from jsonb_object_keys(p_fila->'datos') k where k not in('discapacidad','indigena','pais_nacimiento','entidad_residencia','entidad_nacimiento')) then raise exception 'Característica no homologada';end if;
  if exists(select 1 from jsonb_each(p_fila->'datos') d where d.key in('discapacidad','indigena') and jsonb_typeof(d.value) not in('null','boolean')) then raise exception 'Usa verdadero, falso o desconocido en características';end if;
 end if;
 if p_tabla='inscripciones' then
  insert into public.s911_inscripciones(alumno_programa_id,ciclo_id,desde,hasta,tipo_ingreso,fecha_primer_ingreso,grado_personal,anio_avance_911,situacion,confirmado,evidencia)
  values((p_fila->>'alumno_programa_id')::uuid,(p_fila->>'ciclo_id')::uuid,(p_fila->>'desde')::date,nullif(p_fila->>'hasta','')::date,p_fila->>'tipo_ingreso',nullif(p_fila->>'fecha_primer_ingreso','')::date,p_fila->>'grado_personal',nullif(p_fila->>'anio_avance_911','')::smallint,p_fila->>'situacion',coalesce((p_fila->>'confirmado')::boolean,false),p_fila->>'evidencia')
  on conflict(alumno_programa_id,ciclo_id) do update set desde=excluded.desde,hasta=excluded.hasta,tipo_ingreso=excluded.tipo_ingreso,fecha_primer_ingreso=excluded.fecha_primer_ingreso,grado_personal=excluded.grado_personal,anio_avance_911=excluded.anio_avance_911,situacion=excluded.situacion,confirmado=excluded.confirmado,evidencia=excluded.evidencia,actualizado_por=auth.uid(),actualizado_en=now() returning id into resultado;
 elsif p_tabla='eventos' then
  insert into public.s911_eventos(alumno_programa_id,tipo,fecha,confirmado,evidencia) values((p_fila->>'alumno_programa_id')::uuid,p_fila->>'tipo',(p_fila->>'fecha')::date,coalesce((p_fila->>'confirmado')::boolean,false),p_fila->>'evidencia')
  on conflict(alumno_programa_id,tipo) do update set fecha=excluded.fecha,confirmado=excluded.confirmado,evidencia=excluded.evidencia returning id into resultado;
 elsif p_tabla='complementos' then
  insert into public.s911_complementos(tipo,referencia_id,desde,hasta,datos,evidencia) values(p_fila->>'tipo',p_fila->>'referencia_id',(p_fila->>'desde')::date,nullif(p_fila->>'hasta','')::date,p_fila->'datos',p_fila->>'evidencia')
  on conflict(tipo,referencia_id,desde) do update set hasta=excluded.hasta,datos=excluded.datos,evidencia=excluded.evidencia returning id into resultado;
 else raise exception 'Fuente no admitida';end if;
 insert into public.s911_auditoria(accion,datos) values('FUENTE_'||upper(p_tabla),jsonb_build_object('id',resultado));return resultado;
end $$;

revoke execute on function public.s911_guardar_fuente(text,jsonb) from public, anon;
grant execute on function public.s911_guardar_fuente(text,jsonb) to authenticated;

-- El candado restrictivo del bucket se evalúa aunque exista otra política permisiva.
create policy s911_evidencias_roles on storage.objects as restrictive for all to authenticated
  using (
    bucket_id <> 'estadistica-911'
    or ((select public.s911_autorizado())
      and ((select public.get_my_rol()) = 'ADMINISTRADOR' or (storage.foldername(name))[2] = 'academico'))
  )
  with check (
    bucket_id <> 'estadistica-911'
    or ((select public.s911_autorizado())
      and (storage.foldername(name))[1] = (select auth.uid())::text
      and ((select public.get_my_rol()) = 'ADMINISTRADOR' or (storage.foldername(name))[2] = 'academico'))
  );

create policy s911_evidencias_sesion on storage.objects as restrictive for all to anon
  using (bucket_id <> 'estadistica-911')
  with check (bucket_id <> 'estadistica-911');

alter policy s911_evidencias_lectura on storage.objects to authenticated
using (
  bucket_id = 'estadistica-911'
  and (select public.s911_autorizado())
  and ((select public.get_my_rol()) = 'ADMINISTRADOR' or (storage.foldername(name))[2] = 'academico')
);

alter policy s911_evidencias_alta on storage.objects to authenticated
with check (
  bucket_id = 'estadistica-911'
  and (select public.s911_autorizado())
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and ((select public.get_my_rol()) = 'ADMINISTRADOR' or (storage.foldername(name))[2] = 'academico')
);

commit;
