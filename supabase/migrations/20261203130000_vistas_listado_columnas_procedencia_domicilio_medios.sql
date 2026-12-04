-- Requiere 20261109200000_vistas_privadas_listado_alumnos.sql.
-- Amplía las columnas admitidas por el validador de las vistas privadas.
begin;

do $preflight$
begin
  if to_regprocedure('public._listado_validar_vista_v1(jsonb)') is null then
    raise exception 'Instala primero 20261109200000_vistas_privadas_listado_alumnos.sql.';
  end if;
end
$preflight$;

create or replace function public._listado_validar_vista_v1(c jsonb) returns void
language plpgsql stable set search_path=pg_catalog,public as $$
declare
 k text;
 a jsonb;
 f text;
 opcionales text[] = array[
  'email','grado','edad','sexo','nacimiento','procedencia','escuelaProcedencia',
  'residencia','domicilio','medioConocimiento','pagoTitulacion','pagoCertificado','certificacion'
 ];
begin
 if jsonb_typeof(c) is distinct from 'object' or c->'version' is distinct from '1'::jsonb or octet_length(c::text)>24000 then
  raise exception 'Configuración de vista incompatible o demasiado grande';end if;
 if exists(select 1 from jsonb_object_keys(c) x where x not in ('version','columnas','filtros','filtrosColumnas','orden','fechaEdad')) then raise exception 'La vista contiene opciones desconocidas';end if;
 if jsonb_typeof(c->'columnas') is distinct from 'array' or jsonb_typeof(c->'filtros') is distinct from 'object'
   or jsonb_typeof(c->'filtrosColumnas') is distinct from 'object' or jsonb_typeof(c->'orden') is distinct from 'object'
   or jsonb_typeof(c->'fechaEdad') is distinct from 'object' then raise exception 'Faltan opciones de la vista';end if;
 if jsonb_array_length(c->'columnas')>cardinality(opcionales) or exists(select 1 from jsonb_array_elements(c->'columnas') x
   where jsonb_typeof(x)<>'string' or not((x#>>'{}')=any(opcionales))) then raise exception 'Columna de vista no admitida';end if;
 if exists(select 1 from jsonb_object_keys(c->'filtros') x where x not in ('ciclos','licenciaturas','tiposPlan','turnos','estatus'))
   or exists(select 1 from jsonb_object_keys(c->'orden') x where x not in ('columna','descendente'))
   or exists(select 1 from jsonb_object_keys(c->'fechaEdad') x where x not in ('modo','valor')) then raise exception 'Opciones de vista desconocidas';end if;
 foreach k in array array['ciclos','licenciaturas','tiposPlan','turnos','estatus'] loop
  a=c->'filtros'->k;
  if jsonb_typeof(a) is distinct from 'array' then raise exception 'Filtro de vista inválido: %',k;end if;
  if jsonb_array_length(a)>200 or exists(select 1 from jsonb_array_elements(a) x where jsonb_typeof(x)<>'string' or length(btrim(x#>>'{}'))=0 or length(x#>>'{}')>200) then raise exception 'Filtro de vista fuera de límites';end if;
  if k='ciclos' and exists(select 1 from jsonb_array_elements_text(a) x where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception 'El ciclo de la vista debe conservar su ID';end if;
 end loop;
 for k,a in select * from jsonb_each(c->'filtrosColumnas') loop
  if not(k=any(opcionales)) or not(c->'columnas' ? k) or jsonb_typeof(a) is distinct from 'array' then raise exception 'Filtro de columna no visible';end if;
  if jsonb_array_length(a)>200 or exists(select 1 from jsonb_array_elements(a) x where jsonb_typeof(x)<>'string' or length(btrim(x#>>'{}'))=0 or length(x#>>'{}')>200) then raise exception 'Filtro de columna fuera de límites';end if;
 end loop;
 k=c->'orden'->>'columna';
 if k is null or (k not in ('nombre','licenciatura','turno','estatus','telefonos') and not(c->'columnas' ? k))
   or jsonb_typeof(c->'orden'->'descendente') is distinct from 'boolean' then raise exception 'Orden de vista inválido';end if;
 k=c->'fechaEdad'->>'modo'; f=c->'fechaEdad'->>'valor';
 if k='hoy' then
  if jsonb_typeof(c->'fechaEdad'->'valor') is distinct from 'null' then raise exception 'La fecha actual se calcula al consultar';end if;
 elsif k='fija' then
  if f is null or f !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Fecha de referencia inválida';end if;
  if to_char(f::date,'YYYY-MM-DD')<>f or f::date>(now() at time zone 'America/Mexico_City')::date then raise exception 'Fecha de referencia inválida o futura';end if;
 else raise exception 'Modo de fecha no admitido';end if;
end $$;

commit;
