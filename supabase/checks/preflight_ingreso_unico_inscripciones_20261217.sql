-- Solo lectura. Ejecutar en Supabase ANTES de aplicar 20261217120000_ingreso_unico_en_programa.sql.
-- Comprueba requisitos base (incluida la migración 20261030100000_ingreso_programa_trayectoria.sql)
-- y detecta si existen fechas de primer ingreso contradictorias entre ciclos que requieran revisión manual.

select
  to_regclass('public.inscripciones_ciclo') as inscripciones_ciclo,
  to_regclass('public.inscripciones_ciclo_preparaciones') as preparaciones,
  to_regclass('public.inscripciones_programa_ingreso') as ingreso_maestro,
  to_regclass('public.inscripciones_programa_ingreso_historial') as ingreso_maestro_historial,
  to_regprocedure('public.ic_guardar_lote(uuid,jsonb)') as rpc_guardar_lote,
  to_regprocedure('public.ic_guardar_revision(uuid,jsonb)') as rpc_guardar_revision,
  to_regprocedure('public.ic_validar_preparacion(uuid,uuid,uuid,uuid,jsonb)') as helper_validar_preparacion,
  to_regprocedure('public.ic_contexto_revisado(uuid,uuid,jsonb,jsonb)') as helper_contexto,
  to_regprocedure('public.ic_guardar_ingreso_programa(uuid,integer,uuid,date,text,text,text)') as rpc_guardar_ingreso,
  to_regprocedure('public.ic_acreditar_911(jsonb)') as rpc_911_opcional,
  to_regclass('public.inscripciones_ciclo_fecha_ingreso_respaldo') as respaldo_ya_instalado;

with fechas_ic as (
  select
    ic.alumno_programa_id,
    count(*) filter (where ic.fecha_primer_ingreso is not null) as filas_con_fecha,
    count(distinct ic.fecha_primer_ingreso) filter (where ic.estado <> 'CANCELADA' and ic.fecha_primer_ingreso is not null) as fechas_activas_distintas,
    min(ic.fecha_primer_ingreso) filter (where ic.estado <> 'CANCELADA' and ic.fecha_primer_ingreso is not null) as fecha_min,
    max(ic.fecha_primer_ingreso) filter (where ic.estado <> 'CANCELADA' and ic.fecha_primer_ingreso is not null) as fecha_max
  from public.inscripciones_ciclo ic
  where ic.fecha_primer_ingreso is not null
  group by ic.alumno_programa_id
)
select
  coalesce(sum(f.filas_con_fecha), 0) as total_filas_ic_con_fecha_ingreso,
  count(*) filter (where f.fechas_activas_distintas = 1 and ipi.alumno_programa_id is null) as programas_consolidables_sin_conflicto,
  count(*) filter (where f.fechas_activas_distintas > 1) as programas_con_fechas_contradictorias_en_ic,
  count(*) filter (where f.fechas_activas_distintas = 1 and ipi.fecha is not null and f.fecha_min is distinct from ipi.fecha) as programas_con_discrepancia_vs_ficha,
  (select count(*) from public.inscripciones_ciclo_preparaciones p where p.estado = 'PENDIENTE' and nullif(p.datos->>'fecha_primer_ingreso', '') is not null) as preparaciones_pendientes_con_fecha
from fechas_ic f
left join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = f.alumno_programa_id;

-- Detalle de conflictos (debe devolver 0 filas antes de ejecutar la migración).
select
  f.alumno_programa_id,
  a.matricula,
  a.nombre_completo,
  pe.nombre as programa,
  ipi.fecha as fecha_acreditada_ficha,
  array_agg(distinct ic.fecha_primer_ingreso order by ic.fecha_primer_ingreso) as fechas_en_inscripciones_ciclo
from public.inscripciones_ciclo ic
join public.alumno_programas ap on ap.id = ic.alumno_programa_id
join public.alumnos a on a.id = ap.alumno_id
join public.planes_estudio pe on pe.id = ap.plan_id
left join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = ic.alumno_programa_id
join (
  select alumno_programa_id
  from public.inscripciones_ciclo
  where estado <> 'CANCELADA' and fecha_primer_ingreso is not null
  group by alumno_programa_id
  having count(distinct fecha_primer_ingreso) > 1
) f on f.alumno_programa_id = ic.alumno_programa_id
where ic.estado <> 'CANCELADA' and ic.fecha_primer_ingreso is not null
group by f.alumno_programa_id, a.matricula, a.nombre_completo, pe.nombre, ipi.fecha
union all
select
  ic.alumno_programa_id,
  a.matricula,
  a.nombre_completo,
  pe.nombre as programa,
  ipi.fecha as fecha_acreditada_ficha,
  array_agg(distinct ic.fecha_primer_ingreso order by ic.fecha_primer_ingreso) as fechas_en_inscripciones_ciclo
from public.inscripciones_ciclo ic
join public.alumno_programas ap on ap.id = ic.alumno_programa_id
join public.alumnos a on a.id = ap.alumno_id
join public.planes_estudio pe on pe.id = ap.plan_id
join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = ic.alumno_programa_id
where ic.estado <> 'CANCELADA'
  and ic.fecha_primer_ingreso is not null
  and ipi.fecha is not null
  and ic.fecha_primer_ingreso is distinct from ipi.fecha
group by ic.alumno_programa_id, a.matricula, a.nombre_completo, pe.nombre, ipi.fecha;
