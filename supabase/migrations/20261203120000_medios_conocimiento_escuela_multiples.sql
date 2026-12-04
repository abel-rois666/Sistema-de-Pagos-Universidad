-- Requiere 20261203110000_medio_conocimiento_escuela_alumnos.sql.
begin;

create function public.alumno_medios_conocimiento_validos(p_medios text[])
returns boolean
language sql
immutable
strict
set search_path = pg_catalog
as $$
  select array_ndims(p_medios) = 1
    and cardinality(p_medios) > 0
    and p_medios <@ array[
      'CERCANIA_DOMICILIO', 'DESAYUNO_INFORMATIVO', 'FACEBOOK', 'FERIA_PROFESIOGRAFICA',
      'INSTAGRAM', 'PAGINA_WEB', 'PLATICA_INFORMATIVA_BACHILLERATO', 'RECOMENDACION', 'TIKTOK', 'YOUTUBE',
      'NO_ESPECIFICO'
    ]::text[]
    and cardinality(p_medios) = (select count(distinct medio) from unnest(p_medios) as opciones(medio))
    and (not ('NO_ESPECIFICO' = any(p_medios)) or cardinality(p_medios) = 1);
$$;

alter table public.alumnos
  drop constraint alumnos_medio_conocimiento_escuela_check;

alter table public.alumnos
  alter column medio_conocimiento_escuela type text[]
  using case when medio_conocimiento_escuela is not null then array[medio_conocimiento_escuela] end;

alter table public.alumnos
  add constraint alumnos_medio_conocimiento_escuela_check
  check (public.alumno_medios_conocimiento_validos(medio_conocimiento_escuela));

comment on column public.alumnos.medio_conocimiento_escuela is
  'Medios por los que el alumno conoció la escuela. NULL indica que falta capturar la respuesta. NO_ESPECIFICO es una respuesta exclusiva.';

commit;
