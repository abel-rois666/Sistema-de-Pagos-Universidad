begin;

alter table public.alumnos
  add column medio_conocimiento_escuela text
  constraint alumnos_medio_conocimiento_escuela_check check (
    medio_conocimiento_escuela in (
      'CERCANIA_DOMICILIO', 'DESAYUNO_INFORMATIVO', 'FACEBOOK', 'FERIA_PROFESIOGRAFICA',
      'INSTAGRAM', 'PAGINA_WEB', 'PLATICA_INFORMATIVA_BACHILLERATO', 'RECOMENDACION', 'TIKTOK', 'YOUTUBE'
    )
  );

comment on column public.alumnos.medio_conocimiento_escuela is
  'Respuesta opcional del alumno sobre cómo conoció la escuela. NULL indica que no se ha registrado una respuesta.';

commit;
