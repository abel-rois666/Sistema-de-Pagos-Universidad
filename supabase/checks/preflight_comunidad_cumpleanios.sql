-- =============================================================================
-- PREFLIGHT DE SOLO LECTURA: Módulo Comunidad Universitaria -> Cumpleaños
-- Ejecutar en Supabase SQL Editor antes de aplicar la migración.
-- No modifica tablas, datos ni políticas.
-- =============================================================================

-- 1. Tablas y funciones prerequisito
with requisitos(objeto, tipo) as (
  values
    ('public.alumnos', 'tabla'),
    ('public.empleados', 'tabla'),
    ('public.docentes', 'tabla'),
    ('public.personal_personas', 'tabla'),
    ('public.comunicados_drive_conexion', 'tabla'),
    ('public.calendario_eventos', 'tabla'),
    ('public.usuarios', 'tabla'),
    ('public.get_my_rol()', 'funcion')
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

-- 2. Columnas clave usadas por el padrón unificado de cumpleaños
select
  table_name,
  column_name,
  data_type
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'alumnos' and column_name in ('id', 'matricula', 'nombre_completo', 'nombres', 'apellido_paterno', 'apellido_materno', 'fecha_nacimiento', 'curp', 'telefono', 'celular', 'email', 'licenciatura', 'grado_actual', 'turno', 'estatus'))
    or (table_name = 'docentes' and column_name in ('id', 'persona_id', 'clave_legado', 'nombre_completo', 'rfc', 'curp', 'email', 'estatus'))
    or (table_name = 'empleados' and column_name in ('id', 'persona_id', 'nombres', 'apellido_paterno', 'apellido_materno', 'fecha_nacimiento', 'curp', 'telefono', 'puesto', 'departamento', 'estatus'))
    or (table_name = 'personal_personas' and column_name in ('id', 'datos', 'revision'))
    or (table_name = 'calendario_eventos' and column_name in ('id', 'nombre', 'tipo', 'fecha_inicio', 'fecha_fin', 'suspende_clases'))
    or (table_name = 'comunicados_drive_conexion' and column_name in ('id', 'correo', 'carpeta_raiz_id', 'token_cifrado', 'token_iv'))
    or (table_name = 'usuarios' and column_name in ('id', 'auth_id', 'rol', 'activo', 'preferencia_tema'))
  )
order by table_name, column_name;

-- 3. Nombre real de la(s) restricción(es) CHECK sobre usuarios.rol
select
  c.conname as nombre_restriccion,
  c.contype as tipo,
  pg_get_constraintdef(c.oid) as definicion
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.conrelid = 'public.usuarios'::regclass
  and a.attname = 'rol'
  and c.contype = 'c';

-- 4. Distribución actual de roles y estatus en usuarios
select rol, coalesce(activo, true) as activo, count(*) as cuentas
from public.usuarios
group by rol, coalesce(activo, true)
order by rol, activo desc;

-- 5. Tablas public con RLS activa y conteo de políticas PERMISSIVE / RESTRICTIVE
select
  c.relname as tabla,
  c.relrowsecurity as rls_activa,
  count(p.policyname) filter (where p.permissive = 'PERMISSIVE') as politicas_permissive,
  count(p.policyname) filter (where p.permissive = 'RESTRICTIVE') as politicas_restrictive
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname
where n.nspname = 'public'
  and c.relkind = 'r'
group by c.relname, c.relrowsecurity
order by c.relrowsecurity desc, c.relname;

-- 6. Verificar ausencia de colisión con objetos nuevos de cumpleaños
with nuevos(objeto, tipo) as (
  values
    ('public.cumpleanios_configuracion', 'tabla'),
    ('public.cumpleanios_plantillas', 'tabla'),
    ('public.cumpleanios_disenos', 'tabla'),
    ('public.cumpleanios_envios', 'tabla'),
    ('public.cumpleanios_preferencias_persona', 'tabla'),
    ('public.cumpleanios_telegram_destinos', 'tabla'),
    ('public.cumpleanios_telegram_bitacora', 'tabla'),
    ('public.cumpleanios_auditoria', 'tabla'),
    ('public.cumpleanios_consultar_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_resumen_inicio_v1(integer)', 'funcion'),
    ('public.cumpleanios_guardar_envio_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_actualizar_preferencia_persona_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_guardar_plantilla_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_guardar_configuracion_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_gestionar_telegram_destino_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_service_consultar_alcance_v1(text,jsonb)', 'funcion'),
    ('public.cumpleanios_service_confirmar_envio_telegram_v1(jsonb)', 'funcion'),
    ('public.cumpleanios_service_registrar_diseno_v1(jsonb)', 'funcion')
)
select
  n.objeto,
  n.tipo,
  case
    when n.tipo = 'tabla' then to_regclass(n.objeto) is not null
    else to_regprocedure(n.objeto) is not null
  end as ya_existe
from nuevos n
order by n.tipo, n.objeto;

-- 7. Resumen de cobertura de fecha de nacimiento y doble función
select
  'ALUMNOS_ACTIVOS' as grupo,
  count(*) as total,
  count(*) filter (where fecha_nacimiento is not null) as con_fecha_nacimiento,
  count(*) filter (where fecha_nacimiento is null and nullif(trim(curp), '') is not null) as respaldo_curp_posible
from public.alumnos
where upper(trim(coalesce(estatus, ''))) = 'ACTIVO'
union all
select
  'DOCENTES_ACTIVOS',
  count(*),
  count(*) filter (
    where coalesce(
      nullif(pp.datos->>'fecha_nacimiento', ''),
      e.fecha_nacimiento::text
    ) is not null
  ),
  count(*) filter (
    where coalesce(
      nullif(pp.datos->>'fecha_nacimiento', ''),
      e.fecha_nacimiento::text
    ) is null
    and coalesce(nullif(trim(pp.datos->>'curp'), ''), nullif(trim(d.curp), ''), nullif(trim(e.curp), '')) is not null
  )
from public.docentes d
left join public.personal_personas pp on pp.id = d.persona_id
left join public.empleados e on d.persona_id is not null and e.persona_id = d.persona_id
where upper(trim(coalesce(d.estatus, ''))) = 'ACTIVO'
union all
select
  'ADMINISTRATIVOS_PUROS_ACTIVOS',
  count(*),
  count(*) filter (where e.fecha_nacimiento is not null),
  count(*) filter (where e.fecha_nacimiento is null and nullif(trim(e.curp), '') is not null)
from public.empleados e
where upper(trim(coalesce(e.estatus, ''))) = 'ACTIVO'
  and not exists (
    select 1
    from public.docentes d
    where d.persona_id is not null
      and d.persona_id = e.persona_id
      and upper(trim(coalesce(d.estatus, ''))) = 'ACTIVO'
  );
