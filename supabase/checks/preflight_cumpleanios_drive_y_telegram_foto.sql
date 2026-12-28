-- =============================================================================
-- PREFLIGHT DE SOLO LECTURA: Google Drive único + caché telegram_file_id
-- Fecha: 2026-12-28
-- No modifica tablas, columnas, funciones ni datos.
-- =============================================================================

-- 1. Verificar existencia de tabla y RPCs prerequisito
with requisitos(objeto, tipo) as (
  values
    ('public.cumpleanios_disenos', 'tabla'),
    ('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)', 'funcion'),
    ('public.cumpleanios_service_registrar_diseno_v1(jsonb)', 'funcion'),
    ('public._cumpleanios_poblacion_alcance(text,integer,text)', 'funcion')
)
select
  r.objeto,
  r.tipo,
  case
    when r.tipo = 'tabla' then to_regclass(r.objeto) is not null
    else to_regprocedure(r.objeto) is not null
  end as existe
from requisitos r
order by r.tipo, r.objeto;

-- 2. Verificar si ya existe la columna telegram_file_id en cumpleanios_disenos
select
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'cumpleanios_disenos'
      and column_name = 'telegram_file_id'
  ) as telegram_file_id_ya_existe;

-- 3. Resumen actual de diseños almacenados (Drive vs Storage legado)
select
  count(*) as total_disenos,
  count(*) filter (where drive_file_id is not null) as con_drive_file_id,
  count(*) filter (where storage_path is not null) as con_storage_path_legado,
  count(*) filter (where drive_file_id is null and storage_path is not null) as solo_en_storage
from public.cumpleanios_disenos;

-- 4. Verificar si ya existe la nueva RPC de caché
select
  to_regprocedure('public.cumpleanios_service_guardar_telegram_file_id_v1(text,uuid,integer,text)') is not null
    as rpc_guardar_file_id_ya_existe;
