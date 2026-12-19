-- PREPARADA, NO EJECUTADA EN SUPABASE. Etapa 1 (Expand & Migrate):
-- 1) Respalda fechas de primer ingreso previas de inscripciones_ciclo.
-- 2) Consolida registros sin conflicto hacia el lugar único inscripciones_programa_ingreso.
-- 3) Centraliza nuevas capturas y desbloqueos en inscripciones_programa_ingreso sin repetir el dato en inscripciones_ciclo.
-- Requiere haber aplicado previamente 20261030100000_ingreso_programa_trayectoria.sql y verificado el preflight.
begin;

do $$
declare
  conflictos_ic integer;
  conflictos_ficha integer;
begin
  if to_regclass('public.inscripciones_ciclo') is null
     or to_regclass('public.inscripciones_ciclo_preparaciones') is null
     or to_regclass('public.inscripciones_programa_ingreso') is null
     or to_regclass('public.inscripciones_programa_ingreso_historial') is null then
    raise exception 'Instala primero 20261030100000_ingreso_programa_trayectoria.sql y las migraciones base de inscripciones';
  end if;

  if to_regprocedure('public.ic_guardar_lote(uuid,jsonb)') is null
     or to_regprocedure('public.ic_validar_preparacion(uuid,uuid,uuid,uuid,jsonb)') is null
     or to_regprocedure('public.ic_contexto_revisado(uuid,uuid,jsonb,jsonb)') is null
     or to_regprocedure('public.ic_guardar_ingreso_programa(uuid,integer,uuid,date,text,text,text)') is null then
    raise exception 'Faltan funciones requeridas de inscripciones o trayectoria; revisa el preflight';
  end if;

  if to_regclass('public.inscripciones_ciclo_fecha_ingreso_respaldo') is not null then
    raise exception 'La tabla de respaldo ya existe; verifica si esta migración ya fue aplicada';
  end if;

  select count(*) into conflictos_ic
  from (
    select alumno_programa_id
    from public.inscripciones_ciclo
    where estado <> 'CANCELADA' and fecha_primer_ingreso is not null
    group by alumno_programa_id
    having count(distinct fecha_primer_ingreso) > 1
  ) q;

  if conflictos_ic > 0 then
    raise exception 'Existen % programas con fechas de primer ingreso contradictorias entre ciclos en inscripciones_ciclo; resuélvelos con el preflight antes de migrar', conflictos_ic;
  end if;

  select count(*) into conflictos_ficha
  from public.inscripciones_ciclo ic
  join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = ic.alumno_programa_id
  where ic.estado <> 'CANCELADA'
    and ic.fecha_primer_ingreso is not null
    and ipi.fecha is not null
    and ic.fecha_primer_ingreso is distinct from ipi.fecha;

  if conflictos_ficha > 0 then
    raise exception 'Existen % inscripciones cuya fecha_primer_ingreso difiere de inscripciones_programa_ingreso; resuélvelas manualmente antes de migrar', conflictos_ficha;
  end if;
end $$;

-- 1. Respaldo inmutable de las fechas existentes en inscripciones_ciclo antes de consolidar.
create table public.inscripciones_ciclo_fecha_ingreso_respaldo (
  inscripcion_id uuid primary key references public.inscripciones_ciclo(id) on delete restrict,
  alumno_programa_id uuid not null references public.alumno_programas(id) on delete restrict,
  ciclo_id uuid not null references public.ciclos_escolares(id) on delete restrict,
  tipo_ingreso text not null,
  estado text not null,
  desde date not null,
  fecha_primer_ingreso date not null,
  respaldado_en timestamptz not null default clock_timestamp()
);

alter table public.inscripciones_ciclo_fecha_ingreso_respaldo enable row level security;
revoke all on public.inscripciones_ciclo_fecha_ingreso_respaldo from public, anon, authenticated;
grant select on public.inscripciones_ciclo_fecha_ingreso_respaldo to authenticated;
create policy lectura_control_escolar on public.inscripciones_ciclo_fecha_ingreso_respaldo
  for select to authenticated using (public.ic_autorizado());

insert into public.inscripciones_ciclo_fecha_ingreso_respaldo (
  inscripcion_id, alumno_programa_id, ciclo_id, tipo_ingreso, estado, desde, fecha_primer_ingreso
)
select
  id, alumno_programa_id, ciclo_id, tipo_ingreso, estado, desde, fecha_primer_ingreso
from public.inscripciones_ciclo
where fecha_primer_ingreso is not null;

-- 2. Consolidación segura hacia el lugar maestro único (sin sobreescribir registros ya acreditados en ficha).
with consolidables as (
  select distinct on (ic.alumno_programa_id)
    ic.alumno_programa_id,
    case when ic.tipo_ingreso = 'PRIMER_INGRESO' then ic.ciclo_id else null end as ciclo_id,
    ic.fecha_primer_ingreso as fecha,
    coalesce(auth.uid(), ic.actualizado_por, ic.creado_por) as actor_uid
  from public.inscripciones_ciclo ic
  left join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = ic.alumno_programa_id
  where ic.estado <> 'CANCELADA'
    and ic.fecha_primer_ingreso is not null
    and ipi.alumno_programa_id is null
  order by
    ic.alumno_programa_id,
    (ic.tipo_ingreso = 'PRIMER_INGRESO') desc,
    ic.desde asc,
    ic.id asc
),
insertados as (
  insert into public.inscripciones_programa_ingreso (
    alumno_programa_id, ciclo_id, fecha, calidad, evidencia, motivo, revision, actualizado_en, actualizado_por
  )
  select
    c.alumno_programa_id,
    c.ciclo_id,
    c.fecha,
    'DOCUMENTADA',
    'Consolidado desde inscripción operativa previa',
    'Consolidación inicial a registro único de ingreso por programa',
    1,
    clock_timestamp(),
    c.actor_uid
  from consolidables c
  returning *
)
insert into public.inscripciones_programa_ingreso_historial (
  alumno_programa_id, antes, despues, creado_en, creado_por
)
select
  i.alumno_programa_id,
  null,
  to_jsonb(i),
  clock_timestamp(),
  i.actualizado_por
from insertados i;

-- Si en ficha existía registro previo solo con ciclo (sin fecha), completar su fecha sin perder su ciclo.
with por_completar as (
  select distinct on (ic.alumno_programa_id)
    ic.alumno_programa_id,
    ic.fecha_primer_ingreso as fecha,
    coalesce(auth.uid(), ic.actualizado_por, ic.creado_por) as actor_uid,
    to_jsonb(ipi) as antes_json
  from public.inscripciones_ciclo ic
  join public.inscripciones_programa_ingreso ipi on ipi.alumno_programa_id = ic.alumno_programa_id
  where ic.estado <> 'CANCELADA'
    and ic.fecha_primer_ingreso is not null
    and ipi.fecha is null
  order by ic.alumno_programa_id, (ic.tipo_ingreso = 'PRIMER_INGRESO') desc, ic.desde asc, ic.id asc
),
actualizados as (
  update public.inscripciones_programa_ingreso ipi
  set
    fecha = p.fecha,
    calidad = case when ipi.calidad = 'PENDIENTE' then 'DOCUMENTADA' else ipi.calidad end,
    motivo = 'Consolidación de fecha única desde inscripción operativa previa',
    revision = ipi.revision + 1,
    actualizado_en = clock_timestamp(),
    actualizado_por = p.actor_uid
  from por_completar p
  where ipi.alumno_programa_id = p.alumno_programa_id
  returning ipi.*, p.antes_json
)
insert into public.inscripciones_programa_ingreso_historial (
  alumno_programa_id, antes, despues, creado_en, creado_por
)
select
  a.alumno_programa_id,
  a.antes_json,
  (to_jsonb(a) - 'antes_json'),
  clock_timestamp(),
  a.actualizado_por
from actualizados a;

-- 3. Trigger de coherencia en inscripciones_ciclo: acepta NULL en inscripciones nuevas cuando existe registro maestro.
create or replace function public.ic_validar_ingreso_canonico() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  ingreso public.inscripciones_programa_ingreso;
begin
  if new.estado = 'CANCELADA' then
    return new;
  end if;

  select * into ingreso
  from public.inscripciones_programa_ingreso
  where alumno_programa_id = new.alumno_programa_id;

  if new.tipo_ingreso = 'PRIMER_INGRESO'
     and new.fecha_primer_ingreso is null
     and not (
       ingreso.alumno_programa_id is not null
       and ingreso.calidad in ('DOCUMENTADA', 'APROXIMADA')
       and (ingreso.fecha is not null or ingreso.ciclo_id = new.ciclo_id)
     ) then
    raise exception 'Acredita el ciclo de ingreso del programa o registra su fecha de ingreso';
  end if;

  if ingreso.fecha is not null and new.fecha_primer_ingreso is not null and ingreso.fecha <> new.fecha_primer_ingreso then
    raise exception 'El primer ingreso difiere del acreditado en la ficha. Revisa el ingreso del programa antes de continuar';
  end if;

  if ingreso.fecha is not null and new.desde < ingreso.fecha then
    raise exception 'La inscripción del ciclo no puede ser anterior al ingreso acreditado al programa';
  end if;

  return new;
end $$;

-- 4. Validación de preparaciones: permite primer ingreso acreditado en ficha por fecha o ciclo exacto.
create or replace function public.ic_validar_preparacion(
  p_programa uuid, p_plan uuid, p_ciclo uuid, p_origen uuid, p_datos jsonb
) returns void
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  ap public.alumno_programas;
  pe public.planes_estudio;
  destino public.ciclos_escolares;
  origen public.ciclos_escolares;
  ingreso public.inscripciones_programa_ingreso;
  grado integer;
  desde date;
  hasta date;
  primero date;
begin
  if not public.ic_autorizado() then raise exception 'Sin permiso para preparar inscripciones'; end if;
  select * into ap from public.alumno_programas where id = p_programa;
  if not found or ap.plan_id is distinct from p_plan then raise exception 'El programa cambió desde la consulta'; end if;
  select * into pe from public.planes_estudio where id = p_plan;
  select * into destino from public.ciclos_escolares where id = p_ciclo;
  if destino.id is null or upper(trim(pe.tipo_periodo)) is distinct from upper(trim(destino.tipo_periodo)) or nullif(trim(pe.tipo_periodo),'') is null then
    raise exception 'Revisa el ID y la periodicidad del ciclo de destino';
  end if;
  if p_origen is not null then
    select * into origen from public.ciclos_escolares where id = p_origen;
    if origen.id is null or upper(trim(origen.tipo_periodo)) is distinct from upper(trim(destino.tipo_periodo)) or origen.fecha_inicio is null or destino.fecha_inicio is null or origen.fecha_inicio >= destino.fecha_inicio then
      raise exception 'El origen debe ser un ciclo anterior de la misma periodicidad con fechas definidas';
    end if;
  end if;
  if not(ap.es_vigente and coalesce(upper(ap.estatus) in('ACTIVO','CURSANDO'),false))
     and (p_datos->'admitir_historico' is distinct from 'true'::jsonb or coalesce(length(trim(p_datos->>'motivo')),0) < 20) then
    raise exception 'Confirma y justifica la revisión histórica';
  end if;
  if coalesce(p_datos->>'estado','') not in('CONFIRMADA','BAJA','CANCELADA')
     or coalesce(p_datos->>'tipo_ingreso','') not in('PRIMER_INGRESO','REINGRESO','DESCONOCIDO') then
    raise exception 'Situación o ingreso inválido';
  end if;
  if coalesce(length(trim(p_datos->>'motivo')),0) < 10 or coalesce(length(trim(p_datos->>'evidencia')),0) < 5 then
    raise exception 'Completa motivo y evidencia';
  end if;
  if upper(trim(coalesce(p_datos->>'grado_personal',''))) !~ '^([0-9]+)(ER|RO|DO|TO|VO|MO|NO|º|°)?$' then
    raise exception 'Grado de destino inválido';
  end if;
  grado = substring(trim(p_datos->>'grado_personal') from '^([0-9]+)')::integer;
  if grado < 1 or pe.total_periodos is not null and grado > pe.total_periodos then
    raise exception 'El grado excede la duración del plan';
  end if;
  desde = nullif(p_datos->>'desde','')::date;
  hasta = nullif(p_datos->>'hasta','')::date;
  primero = nullif(p_datos->>'fecha_primer_ingreso','')::date;
  select * into ingreso from public.inscripciones_programa_ingreso where alumno_programa_id = p_programa;
  if desde is null or hasta < desde or primero > desde or (p_datos->>'estado' = 'BAJA' and hasta is null)
     or (p_datos->>'tipo_ingreso' = 'PRIMER_INGRESO' and primero is null and not (
       ingreso.alumno_programa_id is not null
       and ingreso.calidad in ('DOCUMENTADA', 'APROXIMADA')
       and (ingreso.fecha is not null or ingreso.ciclo_id = p_ciclo)
     )) then
    raise exception 'Revisa las fechas de inscripción e ingreso';
  end if;
end $$;

-- 5. Escritura atómica en el lugar único inscripciones_programa_ingreso, guardando NULL en inscripciones_ciclo.fecha_primer_ingreso.
create or replace function public.ic_guardar_lote(p_ciclo uuid, p_filas jsonb) returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  fila jsonb;
  previa public.inscripciones_ciclo;
  nueva public.inscripciones_ciclo;
  ap public.alumno_programas;
  plan public.planes_estudio;
  ingreso_actual public.inscripciones_programa_ingreso;
  ingreso_nuevo public.inscripciones_programa_ingreso;
  periodo text;
  grado integer;
  fecha_desde date;
  fecha_hasta date;
  primer_ingreso date;
  calidad_ingreso text;
  ciclo_ingreso uuid;
  total integer = 0;
begin
  if not public.ic_autorizado() then raise exception 'Sin permiso para confirmar inscripciones'; end if;
  if jsonb_typeof(p_filas) is distinct from 'array' then raise exception 'Formato de lote inválido'; end if;
  if jsonb_array_length(p_filas) not between 1 and 500 then raise exception 'Selecciona entre 1 y 500 inscripciones'; end if;
  if (select count(distinct value->>'alumno_programa_id') from jsonb_array_elements(p_filas)) <> jsonb_array_length(p_filas) then
    raise exception 'Programa repetido en el lote';
  end if;

  select upper(trim(c.tipo_periodo)) into periodo from public.ciclos_escolares c where c.id = p_ciclo for share;
  if not found or nullif(periodo,'') is null then raise exception 'Elige un ciclo con periodicidad definida'; end if;

  for fila in select value from jsonb_array_elements(p_filas) order by value->>'alumno_programa_id' loop
    perform pg_advisory_xact_lock(hashtextextended((fila->>'alumno_programa_id')::uuid::text||':'||p_ciclo::text,271300));
    select * into ap from public.alumno_programas where id = (fila->>'alumno_programa_id')::uuid for share;
    if not found then raise exception 'El programa del alumno ya no existe'; end if;

    select * into plan from public.planes_estudio where id = ap.plan_id for share;
    if not found or upper(trim(plan.tipo_periodo)) is distinct from periodo then
      raise exception 'La periodicidad del programa no corresponde al ID del ciclo';
    end if;

    if not(ap.es_vigente and coalesce(upper(ap.estatus) in('ACTIVO','CURSANDO'),false))
       and (fila->'admitir_historico' is distinct from 'true'::jsonb or coalesce(length(trim(fila->>'motivo')),0) < 20) then
      raise exception 'Confirma y justifica la revisión del programa histórico o no cursable';
    end if;

    if coalesce(fila->>'estado','') not in('CONFIRMADA','BAJA','CANCELADA')
       or coalesce(fila->>'tipo_ingreso','') not in('PRIMER_INGRESO','REINGRESO','DESCONOCIDO') then
      raise exception 'Situación o tipo de ingreso inválido';
    end if;

    if coalesce(length(trim(fila->>'motivo')),0) < 10 or coalesce(length(trim(fila->>'evidencia')),0) < 5 then
      raise exception 'Completa el motivo y la evidencia de inscripción';
    end if;

    if upper(trim(coalesce(fila->>'grado_personal',''))) !~ '^([0-9]+)(ER|RO|DO|TO|VO|MO|NO|º|°)?$' then
      raise exception 'Grado personal inválido';
    end if;
    grado = substring(trim(fila->>'grado_personal') from '^([0-9]+)')::integer;
    if grado < 1 or (plan.total_periodos is not null and grado > plan.total_periodos) then
      raise exception 'El grado personal excede la duración del plan';
    end if;

    fecha_desde = nullif(fila->>'desde','')::date;
    fecha_hasta = nullif(fila->>'hasta','')::date;
    primer_ingreso = nullif(fila->>'fecha_primer_ingreso','')::date;

    if fecha_desde is null or fecha_hasta < fecha_desde or primer_ingreso > fecha_desde or (fila->>'estado' = 'BAJA' and fecha_hasta is null) then
      raise exception 'Revisa vigencia y fecha de primer ingreso';
    end if;

    select * into ingreso_actual
    from public.inscripciones_programa_ingreso
    where alumno_programa_id = ap.id
    for update;

    if primer_ingreso is not null and fila->>'estado' <> 'CANCELADA' then
      if exists(
        select 1 from public.inscripciones_ciclo i
        where i.alumno_programa_id = ap.id
          and i.ciclo_id <> p_ciclo
          and i.estado <> 'CANCELADA'
          and i.desde < primer_ingreso
      ) then
        raise exception 'El primer ingreso no puede ser posterior a una inscripción acreditada previa; revisa la discrepancia';
      end if;

      calidad_ingreso = case when fila->'referencia'->'aplicar_ingreso' = 'true'::jsonb then 'APROXIMADA' else 'DOCUMENTADA' end;
      ciclo_ingreso = case
        when fila->>'tipo_ingreso' = 'PRIMER_INGRESO' then p_ciclo
        when nullif(fila->'referencia'->>'ciclo_ingreso_id','') is not null then (fila->'referencia'->>'ciclo_ingreso_id')::uuid
        else null
      end;

      if ingreso_actual.alumno_programa_id is null then
        insert into public.inscripciones_programa_ingreso (
          alumno_programa_id, ciclo_id, fecha, calidad, evidencia, motivo, revision, actualizado_en, actualizado_por
        ) values (
          ap.id, ciclo_ingreso, primer_ingreso, calidad_ingreso, trim(fila->>'evidencia'), trim(fila->>'motivo'), 1, clock_timestamp(), auth.uid()
        ) returning * into ingreso_nuevo;
        insert into public.inscripciones_programa_ingreso_historial (alumno_programa_id, antes, despues)
        values (ap.id, null, to_jsonb(ingreso_nuevo));
      elsif ingreso_actual.fecha is null then
        update public.inscripciones_programa_ingreso set
          ciclo_id = coalesce(ciclo_id, ciclo_ingreso),
          fecha = primer_ingreso,
          calidad = calidad_ingreso,
          evidencia = trim(fila->>'evidencia'),
          motivo = trim(fila->>'motivo'),
          revision = revision + 1,
          actualizado_en = clock_timestamp(),
          actualizado_por = auth.uid()
        where alumno_programa_id = ap.id
        returning * into ingreso_nuevo;
        insert into public.inscripciones_programa_ingreso_historial (alumno_programa_id, antes, despues)
        values (ap.id, to_jsonb(ingreso_actual), to_jsonb(ingreso_nuevo));
        ingreso_actual = ingreso_nuevo;
      elsif ingreso_actual.fecha is distinct from primer_ingreso then
        if fila->'actualizar_ingreso_programa' is distinct from 'true'::jsonb then
          raise exception 'El primer ingreso difiere del acreditado en la ficha. Desbloquéalo para corregir el registro único del programa';
        end if;
        if fila ? 'ingreso_revision' and coalesce((fila->>'ingreso_revision')::integer, -1) is distinct from ingreso_actual.revision then
          raise exception 'El ingreso del programa cambió en otra sesión. Recarga antes de guardar';
        end if;
        update public.inscripciones_programa_ingreso set
          fecha = primer_ingreso,
          calidad = calidad_ingreso,
          evidencia = trim(fila->>'evidencia'),
          motivo = trim(fila->>'motivo'),
          revision = revision + 1,
          actualizado_en = clock_timestamp(),
          actualizado_por = auth.uid()
        where alumno_programa_id = ap.id
        returning * into ingreso_nuevo;
        insert into public.inscripciones_programa_ingreso_historial (alumno_programa_id, antes, despues)
        values (ap.id, to_jsonb(ingreso_actual), to_jsonb(ingreso_nuevo));
        ingreso_actual = ingreso_nuevo;
      end if;
    elsif fila->>'tipo_ingreso' = 'PRIMER_INGRESO' and fila->>'estado' <> 'CANCELADA' then
      if not (
        ingreso_actual.alumno_programa_id is not null
        and ingreso_actual.calidad in ('DOCUMENTADA', 'APROXIMADA')
        and (ingreso_actual.fecha is not null or ingreso_actual.ciclo_id = p_ciclo)
      ) then
        raise exception 'Acredita el ciclo de ingreso desde la ficha o registra la fecha de primer ingreso';
      end if;
    end if;

    select * into previa from public.inscripciones_ciclo where alumno_programa_id = ap.id and ciclo_id = p_ciclo for update;
    if found then
      if fila->>'inscripcion_id' is distinct from previa.id::text or coalesce((fila->>'revision')::integer,0) <> previa.revision then
        raise exception 'Otra sesión cambió la inscripción. Recarga antes de guardar';
      end if;
      update public.inscripciones_ciclo set
        estado = fila->>'estado',
        desde = fecha_desde,
        hasta = fecha_hasta,
        grado_personal = trim(fila->>'grado_personal'),
        tipo_ingreso = fila->>'tipo_ingreso',
        fecha_primer_ingreso = null,
        evidencia = trim(fila->>'evidencia'),
        motivo = trim(fila->>'motivo'),
        revision = revision + 1,
        actualizado_por = auth.uid(),
        actualizado_en = clock_timestamp()
      where id = previa.id returning * into nueva;
    else
      if coalesce((fila->>'revision')::integer,0) <> 0 or nullif(fila->>'inscripcion_id','') is not null then
        raise exception 'La inscripción cambió. Recarga el lote';
      end if;
      insert into public.inscripciones_ciclo (
        alumno_programa_id, ciclo_id, estado, desde, hasta, grado_personal, tipo_ingreso, fecha_primer_ingreso, evidencia, motivo
      ) values (
        ap.id, p_ciclo, fila->>'estado', fecha_desde, fecha_hasta, trim(fila->>'grado_personal'), fila->>'tipo_ingreso', null, trim(fila->>'evidencia'), trim(fila->>'motivo')
      ) returning * into nueva;
    end if;

    insert into public.inscripciones_ciclo_historial (inscripcion_id, motivo, antes, despues)
    values (nueva.id, nueva.motivo, case when previa.id is null then null else to_jsonb(previa) end, to_jsonb(nueva));
    total = total + 1;
  end loop;
  return total;
end $$;

-- 6. Alinear contexto de revisión para comparar el ingreso desde el lugar único cuando no hay huella nueva.
create or replace function public.ic_contexto_revisado(p_programa uuid, p_ciclo uuid, p_datos jsonb, p_ref jsonb) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  h jsonb; primero jsonb; ultimo jsonb; actual jsonb; inicio date; periodo text; modelo text; periodo_plan text;
  grado integer; propuesto integer; limite integer; ctx jsonb;
  anterior public.inscripciones_ciclo; metadatos public.inscripciones_ciclo_contextos;
  ingreso_maestro public.inscripciones_programa_ingreso;
begin
  if p_ref->>'metodo_desde' = 'HISTORIAL_MAS_ANTIGUO' and p_ref->'aplicar_desde' = 'true'::jsonb then
    raise exception 'El inicio histórico corresponde al ingreso al programa; revisa la fecha efectiva del destino';
  end if;
  if not public.ic_autorizado() then raise exception 'Sin permiso para revisar procedencia'; end if;
  select * into anterior from public.inscripciones_ciclo where alumno_programa_id = p_programa and ciclo_id = p_ciclo;
  select * into metadatos from public.inscripciones_ciclo_contextos where inscripcion_id = anterior.id and revision = anterior.revision;
  select * into ingreso_maestro from public.inscripciones_programa_ingreso where alumno_programa_id = p_programa;

  if p_ref is null or p_ref = 'null'::jsonb then
    if metadatos.id is null then return jsonb_build_object('origen','MANUAL','desde','MANUAL'); end if;
    return (metadatos.contexto - ARRAY['preparacion_id','preparacion_revision','avance_confirmado']) || jsonb_build_object(
      'contexto_previo_id', metadatos.id,
      'origen_anterior', case when metadatos.ciclo_origen_id is not distinct from nullif(p_datos->>'ciclo_origen_id','')::uuid then coalesce(metadatos.contexto->'origen_anterior','"MANUAL"'::jsonb) else '"MANUAL"'::jsonb end,
      'desde', case when anterior.desde is not distinct from nullif(p_datos->>'desde','')::date then coalesce(metadatos.contexto->'desde','"MANUAL"'::jsonb) else '"MANUAL"'::jsonb end,
      'ingreso', case when coalesce(ingreso_maestro.fecha, anterior.fecha_primer_ingreso) is not distinct from nullif(p_datos->>'fecha_primer_ingreso','')::date then coalesce(metadatos.contexto->'ingreso','"MANUAL"'::jsonb) else '"MANUAL"'::jsonb end,
      'grado', case when anterior.grado_personal is not distinct from p_datos->>'grado_personal' then coalesce(metadatos.contexto->'grado','"MANUAL"'::jsonb) else '"MANUAL"'::jsonb end
    );
  end if;

  h = public.ic_trayectorias(array[p_programa])->0;
  if nullif(p_ref->>'huella','') is null or p_ref->>'huella' is distinct from h->>'huella' then
    raise exception 'El historial cambió; vuelve a revisarlo antes de guardar';
  end if;
  select c.fecha_inicio, upper(trim(c.tipo_periodo)) into inicio, periodo from public.ciclos_escolares c where c.id = p_ciclo;
  select upper(coalesce(p.modelo,'')), p.total_periodos, upper(trim(p.tipo_periodo)) into modelo, limite, periodo_plan from public.planes_estudio p where p.id = (h->>'plan_id')::uuid;

  ctx = jsonb_build_object(
    'origen','REVISION_HISTORIAL','huella',h->>'huella','historial',h,'ingreso','MANUAL','grado','MANUAL',
    'origen_anterior', case when anterior.id is not null and metadatos.ciclo_origen_id is not distinct from nullif(p_datos->>'ciclo_origen_id','')::uuid then coalesce(metadatos.contexto->'origen_anterior','"MANUAL"'::jsonb) else '"MANUAL"'::jsonb end,
    'desde', case when anterior.id is not null and anterior.desde is not distinct from nullif(p_datos->>'desde','')::date then coalesce(metadatos.contexto->'desde','"MANUAL"'::jsonb) else '"MANUAL"'::jsonb end,
    'advertencia','El historial disponible orienta la revisión; no acredita el día exacto de inscripción, ingreso real, promoción ni egreso'
  );

  if p_ref ? 'aplicar_desde' and jsonb_typeof(p_ref->'aplicar_desde') is distinct from 'boolean' then raise exception 'La aceptación de la fecha propuesta debe ser explícita'; end if;
  if p_ref ? 'aplicar_origen' and jsonb_typeof(p_ref->'aplicar_origen') is distinct from 'boolean' then raise exception 'La aceptación del origen debe ser explícita'; end if;
  if p_ref->'aplicar_desde' = 'true'::jsonb and p_ref ? 'metodo_desde' and p_ref->>'metodo_desde' is distinct from 'HISTORIAL_MAS_ANTIGUO' then raise exception 'Método de fecha propuesto no reconocido'; end if;

  if (p_ref->'aplicar_desde' = 'true'::jsonb and p_ref->>'metodo_desde' = 'HISTORIAL_MAS_ANTIGUO') or p_ref->'aplicar_origen' = 'true'::jsonb then
    if inicio is null or periodo_plan is distinct from periodo then raise exception 'El destino y el programa deben tener la misma periodicidad y fechas'; end if;
    if exists(select 1 from jsonb_array_elements(h->'ciclos') c where jsonb_array_length(c->'materias') > 0
      and (upper(trim(c->>'tipo_periodo')) is distinct from periodo or nullif(c->>'fecha_inicio','') is null)) then
      raise exception 'Hay antecedentes con periodicidad distinta o sin fecha; revisa la trayectoria';
    end if;
    if p_datos->>'estado' = 'CANCELADA' then raise exception 'Una inscripción cancelada requiere revisión manual'; end if;
  end if;

  if p_ref->'aplicar_desde' = 'true'::jsonb then
    if inicio is null or periodo_plan is distinct from periodo
       or p_ref->>'ciclo_desde_id' is distinct from p_ciclo::text
       or p_ref->>'fecha_desde_propuesta' is distinct from inicio::text
       or p_datos->>'desde' is distinct from inicio::text then
      raise exception 'La fecha propuesta no corresponde al inicio del ciclo de destino';
    end if;
    if (select count(*) from jsonb_array_elements(h->'ciclos') c where c->>'id' = p_ciclo::text) <> 1 then
      raise exception 'No hay un antecedente único del destino para proponer la fecha';
    end if;
    select c into actual from jsonb_array_elements(h->'ciclos') c where c->>'id' = p_ciclo::text;
    if upper(trim(actual->>'tipo_periodo')) is distinct from periodo or actual->>'fecha_inicio' is distinct from inicio::text
       or jsonb_array_length(coalesce(actual->'materias','[]'::jsonb)) = 0 then
      raise exception 'Se requieren calificaciones del mismo alumno y plan en el ciclo de destino';
    end if;
    if p_datos->>'estado' = 'CANCELADA' or nullif(p_datos->>'fecha_primer_ingreso','')::date > inicio or nullif(p_datos->>'hasta','')::date < inicio then
      raise exception 'La fecha real requiere revisión manual por su vigencia o primer ingreso';
    end if;
    if anterior.id is not null then
      if anterior.desde is distinct from inicio then raise exception 'La fecha guardada se conserva; no se sustituye con una propuesta'; end if;
      if metadatos.contexto#>>'{desde,metodo}' is distinct from 'INICIO_CICLO_DESTINO_CON_CALIFICACIONES' then raise exception 'Una fecha ya acreditada no se reclasifica como inferida'; end if;
    end if;
    ctx = ctx || jsonb_build_object('desde', jsonb_build_object('metodo','INICIO_CICLO_DESTINO_CON_CALIFICACIONES','ciclo_id',p_ciclo,'fecha',inicio,'aproximado',true,'materias',jsonb_array_length(actual->'materias')));
  end if;

  if p_ref->'aplicar_origen' = 'true'::jsonb then
    select c into ultimo from jsonb_array_elements(h->'ciclos') c
    where jsonb_array_length(c->'materias') > 0 and (c->>'fecha_inicio')::date < inicio and c->>'id' <> p_ciclo::text
    order by c->>'fecha_inicio' desc, c->>'id' limit 1;
    if ultimo is null or p_datos->>'tipo_ingreso' = 'PRIMER_INGRESO'
       or (select count(*) from jsonb_array_elements(h->'ciclos') c where jsonb_array_length(c->'materias') > 0 and c->>'fecha_inicio' = ultimo->>'fecha_inicio') <> 1
       or p_ref->>'ciclo_origen_propuesto_id' is distinct from ultimo->>'id'
       or p_datos->>'ciclo_origen_id' is distinct from ultimo->>'id' then
      raise exception 'El origen propuesto no coincide con el último ciclo anterior con calificaciones';
    end if;
    if metadatos.ciclo_origen_id is not null and metadatos.ciclo_origen_id::text is distinct from ultimo->>'id' then
      raise exception 'Se conserva el origen guardado; una corrección distinta requiere revisión manual';
    end if;
    ctx = ctx || jsonb_build_object('origen_anterior', jsonb_build_object('metodo','ULTIMO_CICLO_ANTERIOR_CON_CALIFICACIONES','ciclo_id',ultimo->>'id','ciclo_destino_id',p_ciclo,'requiere_revision',true));
  end if;

  if p_ref->'aplicar_ingreso' = 'true'::jsonb then
    if inicio is null or exists(select 1 from jsonb_array_elements(h->'ciclos') c where upper(trim(c->>'tipo_periodo')) is distinct from periodo)
       or exists(select 1 from jsonb_array_elements(h->'ciclos') c where jsonb_array_length(c->'materias') > 0 and nullif(c->>'fecha_inicio','') is null) then
      raise exception 'El historial no permite proponer ingreso de forma única';
    end if;
    select c into primero from jsonb_array_elements(h->'ciclos') c where jsonb_array_length(c->'materias') > 0 order by c->>'fecha_inicio', c->>'id' limit 1;
    if primero is null or (primero->>'fecha_inicio')::date > inicio
       or (select count(*) from jsonb_array_elements(h->'ciclos') c where jsonb_array_length(c->'materias') > 0 and c->>'fecha_inicio' = primero->>'fecha_inicio') <> 1
       or p_ref->>'ciclo_ingreso_id' is distinct from primero->>'id' or p_datos->>'fecha_primer_ingreso' is distinct from primero->>'fecha_inicio' then
      raise exception 'La fecha de ingreso inferida no coincide con la propuesta vigente';
    end if;
    ctx = ctx || jsonb_build_object('ingreso', jsonb_build_object('metodo','INICIO_CICLO_CON_CALIFICACIONES','ciclo_id',primero->>'id','fecha',primero->>'fecha_inicio','aproximado',true));
  end if;

  if p_ref->'aplicar_grado' = 'true'::jsonb then
    select c into actual from jsonb_array_elements(h->'ciclos') c where c->>'id' = p_ciclo::text;
    if actual#>>'{inscripcion,estado}' = 'CONFIRMADA' then
      propuesto = substring(actual#>>'{inscripcion,grado_personal}' from '^([0-9]+)')::integer;
    elsif modelo = 'RIGIDO' and jsonb_array_length(coalesce(actual->'materias','[]'::jsonb)) > 0
       and not exists(select 1 from jsonb_array_elements(actual->'materias') m where m->>'periodo' is null)
       and (select count(distinct m->>'periodo') from jsonb_array_elements(actual->'materias') m) = 1 then
      propuesto = (actual#>>'{materias,0,periodo}')::integer;
    elsif inicio is not null and jsonb_array_length(coalesce(actual->'materias','[]'::jsonb)) = 0 then
      select c into ultimo from jsonb_array_elements(h->'ciclos') c
      where upper(trim(c->>'tipo_periodo')) = periodo and (c->>'fecha_inicio')::date < inicio
        and (jsonb_array_length(c->'materias') > 0 or c#>>'{inscripcion,estado}' = 'CONFIRMADA')
      order by c->>'fecha_inicio' desc, c->>'id' limit 1;
      if ultimo#>>'{inscripcion,estado}' = 'CONFIRMADA'
         and (select count(*) from jsonb_array_elements(h->'ciclos') c where upper(trim(c->>'tipo_periodo')) = periodo and c->>'fecha_inicio' = ultimo->>'fecha_inicio'
          and (jsonb_array_length(c->'materias') > 0 or c#>>'{inscripcion,estado}' = 'CONFIRMADA')) = 1 then
        propuesto = substring(ultimo#>>'{inscripcion,grado_personal}' from '^([0-9]+)')::integer + 1;
      end if;
    end if;
    grado = substring(p_datos->>'grado_personal' from '^([0-9]+)')::integer;
    if propuesto is null or propuesto < 1 or limite is null or propuesto > limite or grado is distinct from propuesto then
      raise exception 'El grado inferido cambió o requiere revisión manual';
    end if;
    ctx = ctx || jsonb_build_object('grado', jsonb_build_object('metodo','ORIENTACION_HISTORIAL','valor',grado,'requiere_decision_academica',true));
  end if;

  return ctx;
end $$;

-- 7. Si el puente 911 está instalado, leer el ingreso desde inscripciones_programa_ingreso (con respaldo heredado).
do $$
begin
  if to_regprocedure('public.ic_acreditar_911(jsonb)') is not null then
    execute $fn$
      create or replace function public.ic_acreditar_911(p_fuentes jsonb) returns jsonb
      language plpgsql security definer set search_path=public,pg_temp as $body$
      declare
        f jsonb;
        ic public.inscripciones_ciclo;
        ingreso_fecha date;
        creadas integer = 0;
        conservadas integer = 0;
      begin
        if not public.ic_autorizado() or not public.s911_autorizado(true) then
          raise exception 'Sin permiso para acreditar fuentes 911';
        end if;
        if jsonb_typeof(p_fuentes) is distinct from 'array' then raise exception 'Formato de fuentes inválido'; end if;
        if jsonb_array_length(p_fuentes) not between 1 and 500 then raise exception 'Selecciona entre 1 y 500 fuentes'; end if;
        if (select count(distinct value->>'id') from jsonb_array_elements(p_fuentes)) <> jsonb_array_length(p_fuentes) then
          raise exception 'Inscripción repetida';
        end if;
        for f in select value from jsonb_array_elements(p_fuentes) order by value->>'id' loop
          select * into ic from public.inscripciones_ciclo where id = (f->>'id')::uuid for share;
          if not found or ic.revision is distinct from (f->>'revision')::integer then
            raise exception 'Una inscripción cambió. Actualiza y revisa antes de acreditar';
          end if;
          if ic.estado = 'CANCELADA' then raise exception 'Una inscripción anulada no se acredita como matrícula'; end if;
          perform pg_advisory_xact_lock(hashtextextended(ic.alumno_programa_id::text||':'||ic.ciclo_id::text, 911));
          if exists(select 1 from public.s911_inscripciones s where s.alumno_programa_id = ic.alumno_programa_id and s.ciclo_id = ic.ciclo_id) then
            conservadas = conservadas + 1;
          else
            select fecha into ingreso_fecha from public.inscripciones_programa_ingreso where alumno_programa_id = ic.alumno_programa_id;
            insert into public.s911_inscripciones (
              alumno_programa_id, ciclo_id, desde, hasta, tipo_ingreso, fecha_primer_ingreso, grado_personal, situacion, confirmado, evidencia
            ) values (
              ic.alumno_programa_id, ic.ciclo_id, ic.desde, ic.hasta, ic.tipo_ingreso,
              coalesce(ingreso_fecha, ic.fecha_primer_ingreso), ic.grado_personal, 'ACTIVO', true,
              ic.evidencia||' · Fuente: inscripción operativa '||ic.id::text||', revisión '||ic.revision::text||'. Confirmada para 911 por Control Escolar.'
            );
            creadas = creadas + 1;
          end if;
        end loop;
        insert into public.s911_auditoria(accion, datos)
        values ('FUENTES_DESDE_INSCRIPCIONES', jsonb_build_object('creadas', creadas, 'conservadas', conservadas, 'referencias', p_fuentes));
        return jsonb_build_object('creadas', creadas, 'conservadas', conservadas);
      end $body$;
    $fn$;
    revoke all on function public.ic_acreditar_911(jsonb) from public, anon;
    grant execute on function public.ic_acreditar_911(jsonb) to authenticated;
  end if;
end $$;

create or replace function public.ic_configuracion() returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
  if not public.ic_autorizado() then raise exception 'Sin permiso para inscripciones'; end if;
  return (
    select jsonb_build_object(
      'version', 5,
      'integrar_promocion', integrar_promocion,
      'puente_911', to_regprocedure('public.ic_acreditar_911(jsonb)') is not null,
      'preparaciones', true,
      'propuesta_fecha_inscripcion', true,
      'propuesta_fecha_historial', true,
      'ingreso_unico_programa', true
    ) from public.inscripciones_ciclo_config where id
  );
end $$;

revoke all on function public.ic_validar_ingreso_canonico(), public.ic_validar_preparacion(uuid,uuid,uuid,uuid,jsonb), public.ic_contexto_revisado(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.ic_guardar_lote(uuid,jsonb), public.ic_configuracion() from public, anon;
grant execute on function public.ic_guardar_lote(uuid,jsonb), public.ic_configuracion() to authenticated;

commit;
