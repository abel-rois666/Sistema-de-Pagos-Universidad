-- Titulación acredita Inglés con evidencia individual de la carga del programa.
-- Requiere 20261201123000_titulacion_ingles_asignado.sql.
begin;

do $preflight$
begin
  if position('ingles_en_reticula' in coalesce(pg_get_functiondef(
    to_regprocedure('public._titulacion_requisitos_v1(uuid,uuid,uuid,uuid,boolean)')), ''))=0 then
    raise exception 'Falta instalar 20261201123000_titulacion_ingles_asignado.sql.';
  end if;
end $preflight$;

create or replace function public._titulacion_requisitos_v1(p_alumno uuid,p_programa uuid,p_pago uuid,p_ss uuid,p_bloquear boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare pr public.alumno_programas;minima numeric;esp boolean;cert public.ficha_certificacion;
 total_ing integer;ingles_reticula integer;aprobadas_ing integer;total_prom integer;con_nota integer;media numeric;total_plan integer;ingles_asignaturas jsonb;
 ss_id uuid=p_ss;ss_estado text='SIN_INICIAR';pago_estado text='SIN_INICIAR';pago_revision boolean=false;
 estados jsonb;total integer=0;pagados integer=0;fila record;importe numeric;hay_vinculos boolean;estado text;
begin
 select * into pr from public.alumno_programas where id=p_programa and alumno_id=p_alumno;
 if pr.id is null then raise exception 'Selecciona un programa del alumno';end if;
 select coalesce(nullif(to_jsonb(c)->>'calificacion_minima_aprobatoria','')::numeric,nullif(to_jsonb(c)->>'calificacion_minima','')::numeric,6),upper(c.nivel_educativo)='ESPECIALIDAD'
 into minima,esp from public.planes_estudio e join public.carreras c on c.id=e.carrera_id where e.id=pr.plan_id;
 if minima is null or minima<=0 or minima>10 then raise exception 'Revisa la calificación mínima de la carrera';end if;
 if p_bloquear then
  perform id from public.asignaturas where plan_id=pr.plan_id for share;
  perform h.id from public.inscripciones_academicas h join public.asignaturas a on a.id=h.asignatura_id where h.alumno_id=p_alumno and a.plan_id=pr.plan_id for share of h;
  perform ag.id from public.alumnos_grupos ag join public.grupos g on g.id=ag.grupo_id
    where ag.alumno_id=p_alumno and g.plan_id=pr.plan_id for share of ag;
  perform id from public.ficha_certificacion where alumno_programa_id=p_programa for share;
 end if;
 select * into cert from public.ficha_certificacion where alumno_id=p_alumno and alumno_programa_id=p_programa and archivado_en is null and tipo_certificado='TOTAL' order by created_at desc limit 1;
 -- La carga de Inglés exige una asignatura individual en el grupo o evidencia en el historial.
 -- Una fila de alumno-grupo sin asignatura no identifica las materias que cursó.
 with materias as (
  select a.id,a.nombre,a.activo is not false activa,coalesce(a.clasificacion_clave,'') clave,
   lower(coalesce(a.clasificacion_nombre,'')) clasificacion,
   upper(translate(btrim(a.nombre),'áéíóúÁÉÍÓÚ','aeiouAEIOU')) ~ '^INGLES\M' ingles
  from public.asignaturas a where a.plan_id=pr.plan_id
 ), revisadas as (
  select m.*,historial.nota,
   m.ingles and (historial.con_evidencia or exists (
    select 1 from public.alumnos_grupos ag join public.grupos g on g.id=ag.grupo_id
    where ag.alumno_id=p_alumno and ag.asignatura_id=m.id and g.plan_id=pr.plan_id
   )) asignada
  from materias m
  cross join lateral (
   select max(h.calificacion_final) filter(where h.calificacion_final between 0 and 10 or h.calificacion_final=-555) nota,
    coalesce(bool_or(
     h.ciclo_id is not null or nullif(btrim(h.ciclo_legado),'') is not null
     or h.calificacion_final is not null or h.promedio_calculado is not null
     or h.parcial_1 is not null or h.parcial_2 is not null or h.parcial_3 is not null
     or h.id_observacion_certificacion is not null
    ),false) con_evidencia
   from public.inscripciones_academicas h where h.alumno_id=p_alumno and h.asignatura_id=m.id
  ) historial
  where m.activa or m.ingles
 ), computables as (
  select *,activa and not ingles and clave<>'266' and (
    clave in ('263','264') or (clave='' and clasificacion<>'complementaria')
   ) promedio
  from revisadas
 )
 select count(*) filter(where activa),count(*) filter(where ingles and (activa or asignada)),
  count(*) filter(where asignada),count(*) filter(where asignada and nota>=minima),
  coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'nombre',nombre,'nota',nota,'aprobada',coalesce(nota>=minima,false)
  ) order by nombre,id) filter(where asignada),'[]'::jsonb),
  count(*) filter(where promedio and (clave<>'264' or nota is not null)),
  count(*) filter(where promedio and nota is not null),trunc(avg(case when nota=-555 then 0 else nota end) filter(where promedio),2)
 into total_plan,ingles_reticula,total_ing,aprobadas_ing,ingles_asignaturas,total_prom,con_nota,media
 from computables;

 -- Solo puede sugerirse automáticamente un SS global cuando no hay otra carrera posible.
 if ss_id is null and not coalesce(esp,false) and (select count(*) from public.alumno_programas where alumno_id=p_alumno)=1
   and (select count(*) from public.servicio_social where alumno_id=p_alumno)=1 then
  select id into ss_id from public.servicio_social where alumno_id=p_alumno;
 end if;
 if ss_id is not null then
  if p_bloquear then perform id from public.servicio_social where id=ss_id for share;end if;
  select case when estatus='LIBERADO' then 'COMPLETADO' else 'EN_CURSO' end into ss_estado from public.servicio_social where id=ss_id and alumno_id=p_alumno;
  if not found then raise exception 'El servicio social no pertenece al alumno';end if;
  if exists(select 1 from public.ficha_titulacion where alumno_programa_id<>p_programa and servicio_social_requisito_id=ss_id and archivado_en is null) then raise exception 'Ese servicio social ya respalda otro programa; requiere revisión individual';end if;
 end if;
 if p_pago is not null then
  if p_bloquear then
   perform id from public.planes_pago where id=p_pago for share;
   perform id from public.planes_pago_detalles where plan_id=p_pago for share;
   perform v.id from public.planes_pago_vinculos_recibo v where v.plan_id=p_pago for share;
   perform r.id from public.recibos r join public.recibos_detalles d on d.recibo_id=r.id join public.planes_pago_vinculos_recibo v on v.recibo_detalle_id=d.id where v.plan_id=p_pago for share of r;
  end if;
  if not exists(select 1 from public.planes_pago where id=p_pago and alumno_id=p_alumno and tipo_plan='Titulación') then raise exception 'Selecciona un plan de Titulación del alumno';end if;
  if exists(select 1 from public.ficha_titulacion where alumno_programa_id<>p_programa and plan_pago_requisito_id=p_pago and archivado_en is null) then raise exception 'El plan de titulación ya respalda otro programa';end if;
  for fila in
   select d.indice_concepto indice,d.concepto,d.cantidad,d.estatus from public.planes_pago_detalles d where d.plan_id=p_pago
   union all
   select i,to_jsonb(p)->>('concepto_'||i),nullif(to_jsonb(p)->>('cantidad_'||i),'')::numeric,to_jsonb(p)->>('estatus_'||i)
    from public.planes_pago p cross join generate_series(1,18) i where p.id=p_pago and not exists(select 1 from public.planes_pago_detalles where plan_id=p_pago)
  loop
   if coalesce(btrim(fila.concepto),'') in ('','0') then continue;end if;
   total=total+1;
   select count(*)>0,coalesce(sum(v.importe) filter(where r.estatus='ACTIVO' and v.anulado_en is null),0) into hay_vinculos,importe
    from public.planes_pago_vinculos_recibo v join public.recibos_detalles d on d.id=v.recibo_detalle_id join public.recibos r on r.id=d.recibo_id
    where v.plan_id=p_pago and v.indice_concepto=fila.indice;
   estado=public._titulacion_estado_pago_v1(fila.estatus);
   if hay_vinculos then
    if fila.cantidad>0 and importe>=fila.cantidad then pagados=pagados+1;end if;
   elsif estado='pagado' then pagados=pagados+1;
   elsif estado='revisar' then pago_revision=true;end if;
  end loop;
  if total>0 then pago_estado=case when total=pagados and not pago_revision then 'COMPLETADO' else 'EN_CURSO' end;end if;
 end if;
 estados=jsonb_build_object('certificado_estudios',case when cert.id is null then 'SIN_INICIAR' when cert.tramite_completado then 'TRAMITADO' else 'EN_TRAMITE' end,
  'ingles',case when (total_ing>0 and aprobadas_ing=total_ing) or (total_plan>0 and ingles_reticula=0) then 'COMPLETADO' when total_ing>0 then 'EN_CURSO' else 'SIN_INICIAR' end,
  'servicio_social_req',ss_estado,'pago_titulacion',pago_estado,
  'promedio_alto_rendimiento',case when total_prom=0 or con_nota<total_prom then 'SIN_INICIAR' when media>=9.50 then 'APLICA' else 'NO_APLICA' end);
 return jsonb_build_object('estados',estados,'alumno_id',p_alumno,'alumno_programa_id',p_programa,'plan_id',pr.plan_id,'plan_pago_id',p_pago,'servicio_social_id',ss_id,'certificacion_id',cert.id,
  'ingles_total',total_ing,'ingles_en_reticula',ingles_reticula,'ingles_aprobadas',aprobadas_ing,'ingles_asignaturas',ingles_asignaturas,'materias_plan',total_plan,'promedio',media,'materias_promedio',total_prom,'materias_con_nota',con_nota,
  'pago_revisar',pago_revision,'pago_conceptos',total,'pago_pagados',pagados,'verificado_en',now(),'criterio_promedio','>=9.50');
end $$;

commit;
