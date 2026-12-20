import test from 'node:test';
import assert from 'node:assert/strict';
import {
  capturaInicial,
  esFechaInscripcion,
  estadoBloqueoFechaIngresoPrograma,
  estadoBloqueoPrimerIngreso,
  etiquetaGradoInscripcion,
  etiquetaGrupoInscripcion,
  etiquetaTurnoInscripcion,
  fechaInstitucionalInscripciones,
  filtrarInscripciones,
  gradoFiltroInscripcion,
  normalizarOrigenInscripcion,
  normalizarSeleccionMulti,
  OPCIONES_MOTIVO_INGRESO_PROGRAMA,
  OPCIONES_MOTIVO_INSCRIPCION,
  OPCIONES_RESPALDO_INSCRIPCION,
  opcionesFiltrosInscripciones,
  ordenarInscripciones,
  seleccionarPaginaInscripciones,
  sincronizarPrimerIngreso,
  SIN_GRADO_FILTRO,
  SIN_GRUPO_FILTRO,
  SIN_TURNO_FILTRO,
  situacionInscripcion,
  turnoFiltroInscripcion,
  validarCapturaInscripcion,
} from '../src/inscripciones/dominio';
import type { CandidatoInscripcion, InscripcionCiclo } from '../src/inscripciones/types';
const inscripcion:InscripcionCiclo={id:'i1',alumno_programa_id:'ap1',ciclo_id:'CUAT',revision:2,estado:'CONFIRMADA',desde:'2026-09-01',hasta:null,grado_personal:'2DO',tipo_ingreso:'REINGRESO',fecha_primer_ingreso:null,evidencia:'Ficha de reinscripción',motivo:'Revisión documentada',procedencia:'CONTROL_ESCOLAR',actualizado_en:'2026-10-27T00:00:00Z'};
const persona=(cambio:Partial<CandidatoInscripcion>={}):CandidatoInscripcion=>({alumno_programa_id:'ap1',alumno_id:'a1',matricula:'PRUEBA-1',nombre:'Persona de prueba',plan_id:'p1',programa:'Derecho',tipo_periodo:'CUATRIMESTRAL',modalidad:'ESCOLARIZADA',grado_sugerido:'3',total_periodos:10,estatus_programa:'ACTIVO',historico:false,compatible:true,grupos:[],fuentes:[],inscripcion:null,...cambio});
test('nuevo ingreso usa el ciclo destino sin exigir origen, conservando fechas reales y grado personal',()=>{
 const v={...capturaInicial(persona()),tipo_ingreso:'PRIMER_INGRESO' as const,ciclo_origen_id:'2026-3',grado_personal:'1ER',desde:'2026-10-20',fecha_primer_ingreso:'2026-10-20',evidencia:'Ficha de primer ingreso',motivo:'Alta acreditada de nuevo ingreso'};
 const lista=normalizarOrigenInscripcion(v);assert.equal(lista.ciclo_origen_id,'');assert.equal(lista.desde,v.desde);assert.equal(lista.fecha_primer_ingreso,v.fecha_primer_ingreso);assert.equal(lista.grado_personal,'1ER');assert.deepEqual(validarCapturaInscripcion(persona(),lista),[]);
 assert.equal(normalizarOrigenInscripcion({...v,tipo_ingreso:'REINGRESO'}).ciclo_origen_id,'2026-3');
 assert.equal(normalizarOrigenInscripcion({...v,tipo_ingreso:'REINGRESO',ciclo_origen_id:'__NINGUNO__'}).ciclo_origen_id,'');
});
test('grupo y pagos no confirman inscripción; inscripción vigente admite alumno sin grupo',()=>{
 assert.equal(situacionInscripcion(persona({grupos:['G1'],fuentes:['Grupo','Plan de pagos (indicio)']}),'2026-09-30'),'PENDIENTE');
 assert.equal(situacionInscripcion(persona({inscripcion}),'2026-09-30'),'SIN_GRUPO');
 assert.equal(situacionInscripcion(persona({inscripcion,grupos:['G1','G1']}),'2026-09-30'),'CON_GRUPO');
});
test('baja conserva vigencia hasta el último día y cancelación anula el registro',()=>{
 const c=persona({inscripcion:{...inscripcion,estado:'BAJA',hasta:'2026-10-01'}});
 assert.equal(situacionInscripcion(c,'2026-09-30'),'SIN_GRUPO');
 assert.equal(situacionInscripcion(c,'2026-10-01'),'SIN_GRUPO');
 assert.equal(situacionInscripcion(c,'2026-10-02'),'BAJA');
 assert.equal(situacionInscripcion({...c,inscripcion:{...inscripcion,estado:'CANCELADA'}},'2026-09-30'),'CANCELADA');
 assert.equal(situacionInscripcion(persona({inscripcion}),'2026-08-30'),'FUERA_FECHA');
});
test('preparación conserva grado del ciclo, sin convertir primer grado en primer ingreso',()=>{
 assert.equal(capturaInicial(persona({inscripcion})).grado_personal,'2DO');
 const v=capturaInicial(persona({grado_sugerido:'1ER'}));
 assert.equal(v.tipo_ingreso,'DESCONOCIDO');assert.equal(v.desde,'');assert.equal(v.fecha_primer_ingreso,'');
});
test('captura exige periodicidad, evidencia, fecha real y duración del programa',()=>{
 const c=persona({inscripcion}),v={...capturaInicial(c),motivo:'Revisión de la inscripción'};
 assert.deepEqual(validarCapturaInscripcion(c,v),[]);
 assert.ok(validarCapturaInscripcion({...c,compatible:false},v).some(e=>e.includes('periodicidades')));
 assert.ok(validarCapturaInscripcion(c,{...v,grado_personal:'11'}).length);
 assert.ok(validarCapturaInscripcion(c,{...v,desde:'2026-02-30'}).length);
 assert.ok(validarCapturaInscripcion(c,{...v,tipo_ingreso:'PRIMER_INGRESO'}).some(e=>e.includes('fecha histórica')));
 assert.ok(validarCapturaInscripcion(c,{...v,fecha_primer_ingreso:'2027-01-01'}).length);
 assert.ok(validarCapturaInscripcion(c,{...v,estado:'BAJA'}).length);
});
test('programas históricos se confirman explícitamente sin cambiar su estatus actual',()=>{
 const c=persona({historico:true,estatus_programa:'EGRESADO',inscripcion}),v={...capturaInicial(c),motivo:'Ficha histórica revisada para este ciclo'};
 assert.ok(validarCapturaInscripcion(c,v).length);
 assert.deepEqual(validarCapturaInscripcion(c,{...v,admitir_historico:true}),[]);
 assert.equal(c.estatus_programa,'EGRESADO');
});
test('filtrar y ordenar antes de paginar conserva selecciones de otras páginas y programas',()=>{
 const a=persona({nombre:'Zeta',alumno_programa_id:'ap1'}),b=persona({nombre:'Ana',alumno_programa_id:'ap2',plan_id:'p2',inscripcion});
 const orden=filtrarInscripciones([a,b],'','','','2026-09-30');assert.deepEqual(orden.map(c=>c.alumno_programa_id),['ap2','ap1']);
 assert.deepEqual(filtrarInscripciones([a,b],'','p2','SIN_GRUPO','2026-09-30').map(c=>c.alumno_programa_id),['ap2']);
 assert.deepEqual(seleccionarPaginaInscripciones(['otra'],[a,b],true),['otra','ap1','ap2']);
 assert.deepEqual(seleccionarPaginaInscripciones(['otra','ap1','ap2'],[a],false),['otra','ap2']);
});
test('fechas válidas y fecha administrativa en México no dependen de UTC',()=>{
 assert.ok(esFechaInscripcion('2024-02-29'));assert.equal(esFechaInscripcion('2026-02-29'),false);
 assert.equal(fechaInstitucionalInscripciones(new Date('2026-10-27T02:00:00Z')),'2026-10-26');
});
test('filtros multiselección de grado, grupo y turno normalizan opciones y filtran antes de paginar',()=>{
 const p1=persona({alumno_programa_id:'ap1',nombre:'Carlos',grado_sugerido:'1ER',grupos:['A1','B2'],turno:'MATUTINO'});
 const p2=persona({alumno_programa_id:'ap2',nombre:'Beatriz',grado_sugerido:'10',grupos:[],turno:'vespertino',inscripcion:{...inscripcion,grado_personal:'2DO'}});
 const p3=persona({alumno_programa_id:'ap3',nombre:'Andrea',grado_sugerido:'',grupos:['A1'],turno:''});
 const filas=[p1,p2,p3];
 const opciones=opcionesFiltrosInscripciones(filas);
 assert.deepEqual(opciones.grados,['1','2',SIN_GRADO_FILTRO]);
 assert.deepEqual(opciones.grupos,['A1','B2',SIN_GRUPO_FILTRO]);
 assert.deepEqual(opciones.turnos,['MATUTINO','VESPERTINO',SIN_TURNO_FILTRO]);
 assert.equal(gradoFiltroInscripcion(p1),'1');
 assert.equal(etiquetaGradoInscripcion(SIN_GRADO_FILTRO),'Sin grado');
 assert.equal(etiquetaGrupoInscripcion(SIN_GRUPO_FILTRO),'Sin grupo asignado');
 assert.equal(turnoFiltroInscripcion(p2),'VESPERTINO');
 assert.equal(etiquetaTurnoInscripcion('VESPERTINO'),'Vespertino');
 assert.equal(etiquetaTurnoInscripcion(SIN_TURNO_FILTRO),'Sin turno');
 assert.deepEqual(filtrarInscripciones(filas,'','','','2026-09-30',{grados:['1','2']}).map(c=>c.alumno_programa_id),['ap2','ap1']);
 assert.deepEqual(filtrarInscripciones(filas,'','','','2026-09-30',{grados:[SIN_GRADO_FILTRO]}).map(c=>c.alumno_programa_id),['ap3']);
 assert.deepEqual(filtrarInscripciones(filas,'','','','2026-09-30',{grupos:['B2',SIN_GRUPO_FILTRO]}).map(c=>c.alumno_programa_id),['ap2','ap1']);
 assert.deepEqual(filtrarInscripciones(filas,'','','','2026-09-30',{turnos:['VESPERTINO',SIN_TURNO_FILTRO]}).map(c=>c.alumno_programa_id),['ap3','ap2']);
 const p4=persona({alumno_programa_id:'ap4',nombre:'Diana',plan_id:'p2',programa:'Psicología'});
 const p5=persona({alumno_programa_id:'ap5',nombre:'Elena',plan_id:'p3',programa:'Contaduría'});
 assert.deepEqual(filtrarInscripciones([p1,p4,p5],'','','','2026-09-30',{planes:['p2','p3']}).map(c=>c.alumno_programa_id),['ap4','ap5']);
 assert.deepEqual(normalizarSeleccionMulti(['1','2'],['1','2','3']),['1','2']);
 assert.deepEqual(normalizarSeleccionMulti(['1','2','3'],['1','2','3']),[]);
 assert.deepEqual(normalizarSeleccionMulti(['1'],['1']),[]);
 assert.deepEqual(normalizarSeleccionMulti(['1','INEXISTENTE','1'],['1','2']),['1']);
});
test('ordenarInscripciones ordena todas las columnas soportadas sin mutar el arreglo original',()=>{
 const a=persona({alumno_programa_id:'ap1',nombre:'Zeta',programa:'Derecho',grado_sugerido:'10',grupos:['G10'],turno:'VESPERTINO',inscripcion:null});
 const b=persona({alumno_programa_id:'ap2',nombre:'Ana',programa:'Administración',grado_sugerido:'2',grupos:['G2'],turno:'MATUTINO',inscripcion:{...inscripcion,grado_personal:'2'}});
 const c=persona({alumno_programa_id:'ap3',nombre:'Beto',programa:'Contaduría',grado_sugerido:'',grupos:[],turno:'',inscripcion:{...inscripcion,estado:'CANCELADA',grado_personal:''}});
 const original=[a,b,c];
 assert.deepEqual(ordenarInscripciones(original,{columna:'alumno',direccion:'desc'},'2026-09-30').map(x=>x.alumno_programa_id),['ap1','ap3','ap2']);
 assert.deepEqual(ordenarInscripciones(original,{columna:'programa',direccion:'asc'},'2026-09-30').map(x=>x.alumno_programa_id),['ap2','ap3','ap1']);
 assert.deepEqual(ordenarInscripciones(original,{columna:'situacion',direccion:'asc'},'2026-09-30').map(x=>x.alumno_programa_id),['ap2','ap1','ap3']);
 assert.deepEqual(ordenarInscripciones(original,{columna:'grado',direccion:'asc'},'2026-09-30').map(x=>x.alumno_programa_id),['ap2','ap1','ap3']);
 assert.deepEqual(ordenarInscripciones(original,{columna:'turno',direccion:'asc'},'2026-09-30').map(x=>x.alumno_programa_id),['ap2','ap1','ap3']);
 assert.deepEqual(ordenarInscripciones(original,{columna:'grupo',direccion:'asc'},'2026-09-30').map(x=>x.alumno_programa_id),['ap2','ap1','ap3']);
 assert.deepEqual(original.map(x=>x.alumno_programa_id),['ap1','ap2','ap3']);
});
test('los catálogos simplificados de respaldo y motivo cumplen validaciones normales e históricas',()=>{
 for(const evidencia of OPCIONES_RESPALDO_INSCRIPCION){
  assert.ok(evidencia.trim().length>=5,`Respaldo demasiado corto: ${evidencia}`);
 }
 for(const motivo of OPCIONES_MOTIVO_INSCRIPCION){
  assert.ok(motivo.trim().length>=20,`Motivo menor a 20 caracteres para históricos: ${motivo}`);
  const candidatoHistorico=persona({historico:true,estatus_programa:'EGRESADO',inscripcion});
  const captura={...capturaInicial(candidatoHistorico),evidencia:OPCIONES_RESPALDO_INSCRIPCION[0],motivo,admitir_historico:true};
  assert.deepEqual(validarCapturaInscripcion(candidatoHistorico,captura),[]);
 }
});
test('sincronizarPrimerIngreso autosincroniza primer ingreso nuevo y respeta desbloqueo o fecha previa',()=>{
 const base=capturaInicial(persona({}));
 const nuevoSync=sincronizarPrimerIngreso({...base,tipo_ingreso:'PRIMER_INGRESO',desde:'2027-01-06'},false,false);
 assert.equal(nuevoSync.fecha_primer_ingreso,'2027-01-06');
 const nuevoDesbloqueado=sincronizarPrimerIngreso({...nuevoSync,fecha_primer_ingreso:'2026-12-01',desde:'2027-01-07'},true,false);
 assert.equal(nuevoDesbloqueado.fecha_primer_ingreso,'2026-12-01');
 const reingresoPrevio=sincronizarPrimerIngreso({...base,tipo_ingreso:'REINGRESO',desde:'2027-01-06',fecha_primer_ingreso:'2025-09-01'},false,true);
 assert.equal(reingresoPrevio.fecha_primer_ingreso,'2025-09-01');
 const acreditadoEnFicha=persona({ingreso_programa:{fecha:'2025-09-01',calidad:'DOCUMENTADA',ciclo_id:'2025-3',revision:1}});
 const sinRepetirEnCiclo={...capturaInicial(acreditadoEnFicha),tipo_ingreso:'PRIMER_INGRESO' as const,desde:'2025-09-01',fecha_primer_ingreso:'',grado_personal:'1',evidencia:'Ficha de inscripción',motivo:'Confirmación de nuevo ingreso'};
 assert.deepEqual(validarCapturaInscripcion(acreditadoEnFicha,sinRepetirEnCiclo,'2027-1'),[]);
});
test('estadoBloqueoPrimerIngreso protege fechas propuestas desde calificaciones y permite alternar bloqueo',()=>{
 // Fecha propuesta sin fecha previa: queda bloqueada y muestra botón Desbloquear
 const propuestaBloqueada=estadoBloqueoPrimerIngreso({lote:false,tipoIngreso:'REINGRESO',fechaPrevia:'',fechaPropuesta:'2025-09-01',desbloqueado:false});
 assert.equal(propuestaBloqueada.fechaProtegida,'2025-09-01');
 assert.equal(propuestaBloqueada.tieneFechaProtegida,true);
 assert.equal(propuestaBloqueada.sincronizadoConCiclo,false);
 assert.equal(propuestaBloqueada.bloqueado,true);
 assert.equal(propuestaBloqueada.mostrarBoton,true);
 // Al desbloquear, el campo queda editable y el botón Bloquear sigue visible
 const propuestaDesbloqueada=estadoBloqueoPrimerIngreso({lote:false,tipoIngreso:'REINGRESO',fechaPrevia:'',fechaPropuesta:'2025-09-01',desbloqueado:true});
 assert.equal(propuestaDesbloqueada.bloqueado,false);
 assert.equal(propuestaDesbloqueada.mostrarBoton,true);
 // Fecha previa de la ficha prevalece sobre propuesta
 const conPrevia=estadoBloqueoPrimerIngreso({lote:false,tipoIngreso:'REINGRESO',fechaPrevia:'2024-09-01',fechaPropuesta:'2025-09-01',desbloqueado:false});
 assert.equal(conPrevia.fechaProtegida,'2024-09-01');
 assert.equal(conPrevia.bloqueado,true);
 assert.equal(conPrevia.mostrarBoton,true);
 // Primer ingreso sin fecha previa ni propuesta: autosincronizado y bloqueado
 const primerIngresoSync=estadoBloqueoPrimerIngreso({lote:false,tipoIngreso:'PRIMER_INGRESO',fechaPrevia:'',fechaPropuesta:'',desbloqueado:false});
 assert.equal(primerIngresoSync.sincronizadoConCiclo,true);
 assert.equal(primerIngresoSync.bloqueado,true);
 assert.equal(primerIngresoSync.mostrarBoton,true);
 // Reingreso sin fecha previa ni propuesta: editable y sin botón de bloqueo
 const vacio=estadoBloqueoPrimerIngreso({lote:false,tipoIngreso:'REINGRESO',fechaPrevia:'',fechaPropuesta:'',desbloqueado:false});
 assert.equal(vacio.bloqueado,false);
 assert.equal(vacio.mostrarBoton,false);
 // Modo lote nunca bloquea ni muestra botón
 const enLote=estadoBloqueoPrimerIngreso({lote:true,tipoIngreso:'PRIMER_INGRESO',fechaPrevia:'2024-09-01',fechaPropuesta:'2025-09-01',desbloqueado:false});
 assert.equal(enLote.bloqueado,false);
 assert.equal(enLote.mostrarBoton,false);
});
test('el catálogo de motivos para ingreso al programa no tiene duplicados y cumple el mínimo SQL',()=>{
 assert.ok(OPCIONES_MOTIVO_INGRESO_PROGRAMA.length>=4);
 assert.equal(new Set(OPCIONES_MOTIVO_INGRESO_PROGRAMA).size,OPCIONES_MOTIVO_INGRESO_PROGRAMA.length);
 for(const motivo of OPCIONES_MOTIVO_INGRESO_PROGRAMA){
  assert.ok(motivo.trim().length>=10,`Motivo menor a 10 caracteres: ${motivo}`);
 }
});
test('estadoBloqueoFechaIngresoPrograma aplica bloqueo condicional en Trayectoria',()=>{
 // Registro nuevo sin propuesta: editable y sin botón
 const nuevo=estadoBloqueoFechaIngresoPrograma({revision:0,fechaGuardada:'',fechaPropuesta:'',desbloqueado:false});
 assert.equal(nuevo.bloqueado,false);
 assert.equal(nuevo.mostrarBoton,false);
 // Registro nuevo tras aplicar propuesta desde calificaciones: bloqueado con botón Desbloquear
 const nuevoPropuesto=estadoBloqueoFechaIngresoPrograma({revision:0,fechaGuardada:'',fechaPropuesta:'2024-10-01',desbloqueado:false});
 assert.equal(nuevoPropuesto.bloqueado,true);
 assert.equal(nuevoPropuesto.mostrarBoton,true);
 assert.equal(nuevoPropuesto.fechaProtegida,'2024-10-01');
 // Desbloqueo y re-bloqueo
 const desbloqueado=estadoBloqueoFechaIngresoPrograma({revision:0,fechaGuardada:'',fechaPropuesta:'2024-10-01',desbloqueado:true});
 assert.equal(desbloqueado.bloqueado,false);
 assert.equal(desbloqueado.mostrarBoton,true);
 // Registro existente acreditado con fecha guardada: inicia bloqueado
 const existente=estadoBloqueoFechaIngresoPrograma({revision:2,fechaGuardada:'2023-09-01',fechaPropuesta:'',desbloqueado:false});
 assert.equal(existente.tieneGuardada,true);
 assert.equal(existente.bloqueado,true);
 assert.equal(existente.mostrarBoton,true);
 assert.equal(existente.fechaProtegida,'2023-09-01');
 // Registro existente sin fecha guardada: editable y sin botón
 const existenteSinFecha=estadoBloqueoFechaIngresoPrograma({revision:1,fechaGuardada:'',fechaPropuesta:'',desbloqueado:false});
 assert.equal(existenteSinFecha.bloqueado,false);
 assert.equal(existenteSinFecha.mostrarBoton,false);
 // Si en un registro existente se aplica nueva propuesta, prevalece la propuesta
 const reemplazo=estadoBloqueoFechaIngresoPrograma({revision:2,fechaGuardada:'2023-09-01',fechaPropuesta:'2024-10-01',desbloqueado:false});
 assert.equal(reemplazo.fechaProtegida,'2024-10-01');
 assert.equal(reemplazo.bloqueado,true);
});
