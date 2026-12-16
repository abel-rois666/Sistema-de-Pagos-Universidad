\set ON_ERROR_STOP on
do $$begin
  if current_database()<>'ensayo_titulacion' or inet_server_port()<>55476 then raise exception 'Solo base local ficticia'; end if;
end $$;

insert into usuarios(auth_id,activo,rol) values (u('admin'),true,'ADMINISTRADOR'),(u('caja'),true,'CAJERO');
select set_config('request.jwt.claim.sub',u('admin')::text,false);
insert into alumnos(id,estatus,turno,grado_actual) values (u('al'), 'ACTIVO', 'Matutino','2');
insert into carreras values (u('car'),'Carrera ficticia','LICENCIATURA',6);
insert into planes_estudio (id,carrera_id,nombre,clave_legado) values
  (u('plan'),u('car'),'Plan ficticio','FIC'),(u('otro'),u('car'),'Otro plan','OTRO');
insert into alumno_programas(id,alumno_id,plan_id,es_vigente) values
  (u('programa'),u('al'),u('plan'),true),(u('otro-programa'),u('al'),u('otro'),false);
insert into ciclos_escolares(id,nombre,tipo_periodo,fecha_inicio,fecha_termino) values
  (u('anterior'),'2025-2','Semestral','2025-07-01','2025-12-31'),
  (u('origen'),'2026-1','Semestral','2026-01-01','2026-06-30'),
  (u('destino'),'2026-2','Semestral','2026-07-01','2026-12-31');
insert into asignaturas(id,plan_id,nombre,clave_legado)
  select u('ing-'||i),u('plan'),'Inglés '||i,'ING-'||i from generate_series(1,8) i;
insert into asignaturas(id,plan_id,nombre,clave_legado) values
  (u('estadistica'),u('plan'),'Estadística','EST'),(u('historia'),u('plan'),'Historia','HIS'),
  (u('ingles-otro'),u('otro'),'Inglés I','ING-O');
insert into grupos(id,ciclo_id,plan_id,codigo_grupo,turno) values
  (u('grupo-destino'),u('destino'),u('plan'),'G-2','Matutino');
insert into docentes_grupos_asignaturas(grupo_id,asignatura_id) values
  (u('grupo-destino'),u('estadistica')),(u('grupo-destino'),u('historia')),(u('grupo-destino'),u('ing-4'));
insert into alumnos_grupos(alumno_id,grupo_id,asignatura_id) values (u('al'),u('grupo-destino'),u('ing-4'));
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final) values
  (u('ord'),u('al'),u('origen'),u('estadistica'),'ORDINARIO',5),
  (u('np'),u('al'),u('origen'),u('historia'),'ORDINARIO',-555),
  (u('i1'),u('al'),u('origen'),u('ing-1'),'ORDINARIO',8),
  (u('i2'),u('al'),u('origen'),u('ing-2'),'ORDINARIO',9),
  (u('i3'),u('al'),u('origen'),u('ing-3'),'ORDINARIO',8),
  (u('otro-i'),u('al'),u('origen'),u('ingles-otro'),'ORDINARIO',10);

select comprobar('4 asignadas y 3 aprobadas, sin contar Inglés de otro plan',
  (titulacion_requisitos_v1(u('al'),u('programa'))->>'ingles_total')::int=4
  and (titulacion_requisitos_v1(u('al'),u('programa'))->>'ingles_aprobadas')::int=3
  and titulacion_requisitos_v1(u('al'),u('programa'))->'estados'->>'ingles'='EN_CURSO');
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final)
  values (u('i4'),u('al'),u('destino'),u('ing-4'),'ORDINARIO',8);
select comprobar('4 de 4 acreditan Inglés aunque la retícula contiene 8',
  (titulacion_requisitos_v1(u('al'),u('programa'))->>'ingles_en_reticula')::int=8
  and (titulacion_requisitos_v1(u('al'),u('programa'))->>'ingles_total')::int=4
  and titulacion_requisitos_v1(u('al'),u('programa'))->'estados'->>'ingles'='COMPLETADO');

-- Simula cuatro materias adicionales que se ofrecían al grupo, pero carecen de asignación individual.
alter table inscripciones_academicas alter column ciclo_id drop not null;
insert into grupos(id,ciclo_id,plan_id,codigo_grupo,turno) values
  (u('grupo-legado'),u('anterior'),u('plan'),'G-LEGADO','Matutino');
insert into alumnos_grupos(alumno_id,grupo_id) values (u('al'),u('grupo-legado'));
insert into docentes_grupos_asignaturas(grupo_id,asignatura_id)
  select u('grupo-legado'),u('ing-'||i) from generate_series(5,8) i;
insert into inscripciones_academicas(id,alumno_id,asignatura_id,tipo_evaluacion)
  values (u('ingles-vacio'),u('al'),u('ing-8'),'Extraordinario');
select comprobar('4 de 4 aunque el grupo legado ofrecía las otras 4 y quedó una fila vacía',
  titulacion_requisitos_v1(u('al'),u('programa')) @>
    '{"ingles_total":4,"ingles_en_reticula":8,"ingles_aprobadas":4,"estados":{"ingles":"COMPLETADO"}}');
update asignaturas set activo=false where id=u('ing-1');
select comprobar('el verificador para guardar y cerrar también acredita una asignatura inactiva ya aprobada',
  public._titulacion_requisitos_v1(u('al'),u('programa'),null,null,true) @> jsonb_build_object(
    'ingles_total',4,'ingles_aprobadas',4,'estados','{"ingles":"COMPLETADO"}'::jsonb,
    'ingles_asignaturas',jsonb_build_array(jsonb_build_object('id',u('ing-1'),'nota',8,'aprobada',true))));
insert into alumnos_grupos(alumno_id,grupo_id,asignatura_id) values (u('al'),u('grupo-legado'),u('ing-6'));
select comprobar('una asignación individual de Inglés sin nota sí queda pendiente',
  titulacion_requisitos_v1(u('al'),u('programa')) @> jsonb_build_object(
    'ingles_total',5,'ingles_aprobadas',4,'estados','{"ingles":"EN_CURSO"}'::jsonb,
    'ingles_asignaturas',jsonb_build_array(jsonb_build_object('id',u('ing-6'),'nota',null,'aprobada',false))));
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final)
  values (u('ingles-6-np'),u('al'),u('anterior'),u('ing-6'),'ORDINARIO',-555),
    (u('ingles-6-extra'),u('al'),u('destino'),u('ing-6'),'EXTRAORDINARIO',9);
select comprobar('la mejor nota final acredita la materia sin contar dos veces sus intentos',
  titulacion_requisitos_v1(u('al'),u('programa')) @> jsonb_build_object(
    'ingles_total',5,'ingles_aprobadas',5,'estados','{"ingles":"COMPLETADO"}'::jsonb,
    'ingles_asignaturas',jsonb_build_array(jsonb_build_object('id',u('ing-6'),'nota',9,'aprobada',true))));

insert into planes_pago(id,alumno_id,ciclo_id,tipo_plan,concepto_1,cantidad_1,estatus_1)
  values (u('pago-factura'),u('al'),u('destino'),'Titulación','Derechos de titulación',1600,'F-FAC-001');
select comprobar('la consulta de Titulación acredita una factura histórica sin vínculo',
  titulacion_requisitos_v1(u('al'),u('programa'),u('pago-factura')) @>
    '{"pago_conceptos":1,"pago_pagados":1,"estados":{"pago_titulacion":"COMPLETADO"}}');

insert into planes_pago_detalles(plan_id,indice_concepto,concepto,cantidad,estatus)
  values (u('pago-factura'),1,'Derechos de titulación',1600,null);
do $$
declare caso record; resultado jsonb;
begin
  for caso in select * from (values
    ('F-10000','COMPLETADO',false),
    ('R-123; f-fac-001 (Pagado $1,600.00)','COMPLETADO',false),
    ('F-5D43A5E1-CA5A-4DD2-8910-EAD4E02FA711','COMPLETADO',false),
    ('F-FAC-001 (Abono $1,000, Resta $600)','EN_CURSO',false),
    ('F-FAC-001 CANCELADO','EN_CURSO',false),
    ('F-FAC-001 NO PAGADO','EN_CURSO',false),
    ('F-FAC-001 (Por revisar en caja)','EN_CURSO',true),
    ('F-POR-REVISAR','EN_CURSO',true),
    ('F-FAC--001','EN_CURSO',true),
    ('R-FAC-001','EN_CURSO',true)
  ) as ejemplos(estatus, estado, revisar) loop
    update planes_pago_detalles set estatus=caso.estatus where plan_id=u('pago-factura');
    resultado := titulacion_requisitos_v1(u('al'),u('programa'),u('pago-factura'));
    perform comprobar('Titulación interpreta ' || caso.estatus,
      resultado @> jsonb_build_object('pago_revisar',caso.revisar,
        'estados',jsonb_build_object('pago_titulacion',caso.estado)));
  end loop;
end $$;

update planes_pago_detalles set estatus='F-FAC-001' where plan_id=u('pago-factura');
insert into recibos values (u('recibo-factura'),'ACTIVO');
insert into recibos_detalles values (u('detalle-factura'),u('recibo-factura'));
insert into planes_pago_vinculos_recibo(plan_id,indice_concepto,recibo_detalle_id,importe)
  values (u('pago-factura'),1,u('detalle-factura'),1000);
select comprobar('el vínculo parcial sigue prevaleciendo sobre la factura histórica',
  titulacion_requisitos_v1(u('al'),u('programa'),u('pago-factura'))->'estados'->>'pago_titulacion'='EN_CURSO');
update planes_pago_vinculos_recibo set importe=1600 where plan_id=u('pago-factura');
select comprobar('el vínculo por el importe completo acredita el pago',
  titulacion_requisitos_v1(u('al'),u('programa'),u('pago-factura'))->'estados'->>'pago_titulacion'='COMPLETADO');
update recibos set estatus='CANCELADO' where id=u('recibo-factura');
select comprobar('un recibo vinculado cancelado impide acreditar por el folio histórico',
  titulacion_requisitos_v1(u('al'),u('programa'),u('pago-factura'))->'estados'->>'pago_titulacion'='EN_CURSO');
select comprobar('el intérprete mantiene el acceso restringido',
  not has_function_privilege('anon','public._titulacion_estado_pago_v1(text)','EXECUTE')
  and not has_function_privilege('authenticated','public._titulacion_estado_pago_v1(text)','EXECUTE'));

select comprobar('NP ordinario habilita primer extraordinario y recursamiento',
  public._regularizacion_estado_v1(u('np')) @> '{"siguiente_extraordinario":1,"permite_recursamiento":true}');
select importar_kardex_ges_v1(u('al'),jsonb_build_array(jsonb_build_object(
  'alumno_id',u('al'),'asignatura_id',u('historia'),'ciclo_legado','2026-1',
  'ciclo_id',u('origen'),'tipo_evaluacion','1ER_EXTRAORDINARIO','calificacion_final',-555)));
select comprobar('reconoce el extraordinario histórico del mismo ciclo',
  public._regularizacion_estado_v1(u('np')) @> '{"primera":-555,"siguiente_extraordinario":2,"permite_recursamiento":true}');
select comprobar('el 5 habilita solo el primer extraordinario',
  public._regularizacion_estado_v1(u('ord')) @> '{"siguiente_extraordinario":1,"permite_recursamiento":false}');
select calificaciones_guardar_intento_v1(u('ord'),(select updated_at from inscripciones_academicas where id=u('ord')),'EXTRAORDINARIO',1,4);
do $$begin
  perform calificaciones_guardar_intento_v1(u('ord'),(select updated_at from inscripciones_academicas where id=u('ord')),'EXTRAORDINARIO',1,5);
  raise exception 'FALLO: un segundo envío repitió el extraordinario 1';
exception when serialization_failure then raise notice 'OK: un segundo envío del mismo intento es rechazado';
end $$;
select calificaciones_guardar_intento_v1(u('ord'),(select updated_at from inscripciones_academicas where id=u('ord')),'EXTRAORDINARIO',2,5);
select comprobar('dos extraordinarios reprobados habilitan recursar',public._regularizacion_estado_v1(u('ord')) @> '{"permite_recursamiento":true}');
select comprobar('aparece el grupo compatible', (select count(*)=1 from calificaciones_grupos_recursamiento_v1(u('ord'))));
select calificaciones_guardar_intento_v1(u('ord'),(select updated_at from inscripciones_academicas where id=u('ord')),'RECURSAMIENTO',p_grupo=>u('grupo-destino'));
select comprobar('el recursamiento inscribe solo esa materia', exists(
  select 1 from alumnos_grupos where grupo_id=u('grupo-destino') and asignatura_id=u('estadistica'))
  and not exists (select 1 from alumnos_grupos where grupo_id=u('grupo-destino') and asignatura_id=u('historia')));
select comprobar('se conservan los tres resultados por separado',
  (select count(*)=3 from inscripciones_academicas where asignatura_id=u('estadistica') and ciclo_id=u('origen'))
  and (select calificacion_final=5 from inscripciones_academicas where id=u('ord')));
select comprobar('la nota de recursamiento se actualiza desde la captura de grupo',
  guardar_calificaciones_lote_v1(
    (select jsonb_agg(to_jsonb(i)||'{"calificacion_final":8,"estatus":"ACREDITADA","bloqueo_final":true}')
     from inscripciones_academicas i where i.inscripcion_origen_id=u('ord') and tipo_evaluacion='RECURSAMIENTO'),
    (select jsonb_agg(to_jsonb(i)) from inscripciones_academicas i
     where i.inscripcion_origen_id=u('ord') and tipo_evaluacion='RECURSAMIENTO'))=1);
select comprobar('el origen y recursamiento preservan sus IDs y tipos al importar',
  importar_kardex_ges_v1(u('al'),jsonb_build_array(jsonb_build_object(
    'alumno_id',u('al'),'asignatura_id',u('estadistica'),'ciclo_legado','2026-1',
    'ciclo_id',u('origen'),'tipo_evaluacion','ORDINARIO','calificacion_final',10)))=0);
select comprobar('consultar devuelve el recursamiento acreditado', exists(
  select 1 from jsonb_array_elements(calificaciones_regularizacion_v1(u('al'),u('origen'))) f
  where f->>'id'=u('ord')::text and f->'recursamiento' @> '{"nota":8}'));

insert into asignaturas(id,plan_id,nombre,clave_legado) values (u('quimica'),u('plan'),'Química','QUI');
insert into ciclos_escolares(id,nombre,tipo_periodo,fecha_inicio) values
  (u('homonimo'),'2026-1','Cuatrimestral','2026-01-05');
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final) values
  (u('qui-ord-1'),u('al'),u('origen'),u('quimica'),'ORDINARIO',5),
  (u('qui-ord-2'),u('al'),u('homonimo'),u('quimica'),'ORDINARIO',5),
  (u('qui-extra-2'),u('al'),u('homonimo'),u('quimica'),'1ER EXTRAORDINARIO',4);
select comprobar('no bloquea con el extraordinario de otra ordinaria en un ciclo homónimo',
  _regularizacion_estado_v1(u('qui-ord-1')) @> '{"siguiente_extraordinario":1,"historial_por_revisar":[]}');
select comprobar('el intento histórico cuenta para la ordinaria de su propio ciclo',
  _regularizacion_estado_v1(u('qui-ord-2')) @> '{"primera":4,"siguiente_extraordinario":2}');
select comprobar('se guarda el primer extraordinario en el ciclo seleccionado',
  calificaciones_guardar_intento_v1(u('qui-ord-1'),
    (select updated_at from inscripciones_academicas where id=u('qui-ord-1')),'EXTRAORDINARIO',1,4) is not null);
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final)
  values (u('qui-extra-ambiguo'),u('al'),u('destino'),u('quimica'),'EXTRAORDINARIO',-555);
select comprobar('un intento de otro ciclo sin ordinaria identificable sigue en revisión y se muestra',
  _regularizacion_estado_v1(u('qui-ord-1')) @> '{"siguiente_extraordinario":null,"permite_recursamiento":false,
    "historial_por_revisar":[{"ciclo":"2026-2","calificacion":-555,"tipo_periodo":"Semestral"}]}');

-- La base ficticia simula los registros legados de regularización sin ciclo.
insert into asignaturas(id,plan_id,nombre,clave_legado) values (u('ingles-vii'),u('plan'),'Inglés VII','ING-VII');
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final) values
  (u('ivii-ordinario'),u('al'),u('origen'),u('ingles-vii'),'ORDINARIO',5),
  (u('ivii-extra-vacio'),u('al'),null,u('ingles-vii'),'Extraordinario',null);
select comprobar('el extraordinario sin ciclo ni calificación no impide capturar con 5 ordinario',
  _regularizacion_estado_v1(u('ivii-ordinario')) @> '{"siguiente_extraordinario":1,"historial_por_revisar":[]}');
select comprobar('el primer extraordinario se guarda y la fila legada vacía se conserva',
  calificaciones_guardar_intento_v1(u('ivii-ordinario'),
    (select updated_at from inscripciones_academicas where id=u('ivii-ordinario')),'EXTRAORDINARIO',1,5) is not null);
select comprobar('la fila vacía conserva su identidad y sus datos',
  exists(select 1 from inscripciones_academicas where id=u('ivii-extra-vacio')
    and ciclo_id is null and calificacion_final is null and inscripcion_origen_id is null));
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final) values
  (u('ivii-extra-np'),u('al'),null,u('ingles-vii'),'Extraordinario',-555);
select comprobar('un NP sin ciclo conserva el bloqueo con el motivo preciso',
  _regularizacion_estado_v1(u('ivii-ordinario')) @> '{"siguiente_extraordinario":null,
    "historial_por_revisar":[{"calificacion":-555,"detalle":"El registro no tiene un ciclo vinculado."}]}');

select comprobar('la clave histórica del caso de producción fue sustituida',
  not exists (select 1 from pg_constraint
    where conrelid='inscripciones_academicas'::regclass and conname='inscripciones_academicas_alumno_asignatura_ciclo_key')
  and to_regclass('inscripciones_academicas_curso_por_ciclo_key') is not null);
do $$begin
  insert into inscripciones_academicas(alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final)
    values (u('al'),u('origen'),u('estadistica'),'ORDINARIO',6);
  raise exception 'FALLO: se permitió una segunda inscripción de curso en el mismo ciclo';
exception when unique_violation then
  raise notice 'OK: se conserva la unicidad de la inscripción de curso';
end $$;

insert into asignaturas(id,plan_id,nombre,clave_legado) values (u('redes'),u('plan'),'Redes','RED');
insert into inscripciones_academicas(id,alumno_id,ciclo_id,asignatura_id,tipo_evaluacion,calificacion_final)
  values (u('red-ord'),u('al'),u('origen'),u('redes'),'ORDINARIO',5);
do $$begin
  perform calificaciones_guardar_intento_v2(u('red-ord'),
    (select updated_at from inscripciones_academicas where id=u('red-ord')),'EXTRAORDINARIO',1,5,null,null);
  raise exception 'FALLO: se guardó un extraordinario sin ciclo';
exception when raise_exception then
  if sqlerrm<>'Selecciona el ciclo escolar del extraordinario.' then raise; end if;
  raise notice 'OK: el ciclo del extraordinario es obligatorio';
end $$;
do $$begin
  perform calificaciones_guardar_intento_v2(u('red-ord'),
    (select updated_at from inscripciones_academicas where id=u('red-ord')),'EXTRAORDINARIO',1,4,null,u('anterior'));
  raise exception 'FALLO: se guardó un extraordinario anterior al ordinario';
exception when raise_exception then
  if sqlerrm<>'El ciclo elegido terminó antes de que empezara el ciclo del ordinario.' then raise; end if;
  raise notice 'OK: se rechaza un ciclo que terminó antes del ordinario';
end $$;
select calificaciones_guardar_intento_v2(u('red-ord'),
  (select updated_at from inscripciones_academicas where id=u('red-ord')),'EXTRAORDINARIO',1,4,null,u('destino'));
do $$begin
  perform calificaciones_guardar_intento_v2(u('red-ord'),
    (select updated_at from inscripciones_academicas where id=u('red-ord')),'EXTRAORDINARIO',2,9,null,u('origen'));
  raise exception 'FALLO: se guardó el segundo extraordinario antes del primero';
exception when raise_exception then
  if sqlerrm<>'El ciclo elegido terminó antes de que empezara el ciclo del primer extraordinario.' then raise; end if;
  raise notice 'OK: se rechaza un ciclo que terminó antes del primer extraordinario';
end $$;
select calificaciones_guardar_intento_v2(u('red-ord'),
  (select updated_at from inscripciones_academicas where id=u('red-ord')),'EXTRAORDINARIO',2,9,null,u('destino'));
select comprobar('ambos extraordinarios aparecen con el ciclo elegido y el ordinario conserva su nota',
  exists(select 1 from jsonb_array_elements(calificaciones_regularizacion_v1(u('al'),u('origen'))) dato
    where dato->>'id'=u('red-ord')::text and (dato->>'final_ordinaria')::numeric=5
      and (dato->'extraordinarios') @> jsonb_build_array(
        jsonb_build_object('numero',1,'ciclo_id',u('destino'),'nombre','2026-2'),
        jsonb_build_object('numero',2,'ciclo_id',u('destino'),'nombre','2026-2'))));

select set_config('request.jwt.claim.sub',u('caja')::text,false);
do $$begin
  perform calificaciones_regularizacion_v1(u('al'),u('origen'));
  raise exception 'FALLO: caja accedió al historial de intentos';
exception when insufficient_privilege then raise notice 'OK: caja no puede consultar intentos';
end $$;
