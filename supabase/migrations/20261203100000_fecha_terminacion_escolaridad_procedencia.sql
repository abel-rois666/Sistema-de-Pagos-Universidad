begin;

alter table public.alumnos
  add column if not exists fecha_terminacion_procedencia date;

comment on column public.alumnos.fecha_terminacion_procedencia is
  'Fecha de terminación de la escolaridad de procedencia. Se captura en la ficha del alumno y no se importa desde GES.';

commit;
