import assert from 'node:assert/strict';
import test from 'node:test';
import type { EventoAcademico } from '../src/calendario/service';
import { camposPredeterminados, ciclosParaConstancia, nombreConstancia, prepararConstancia } from '../src/reportes/documentosAcademicos/constancia';
import { cicloMateria, observacionMateria, prepararHistorial, vacacionesDocumento, type ExpedienteDocumento, type MateriaDocumento } from '../src/reportes/documentosAcademicos/dominio';
import { codigoExpedicionValido, direccionVerificacion, esValidezExpedicion, referenciaExpedicion } from '../src/reportes/documentosAcademicos/verificacion';

const ciclo = (id: string, nombre: string, inicio: string, fin: string) =>
  ({ id, nombre, fecha_inicio: inicio, fecha_termino: fin, tipo_periodo: 'Semestral' });
const anterior = ciclo('previo', '2026-1', '2026-01-12', '2026-06-20');
const actual = ciclo('actual', '2026-2', '2026-08-01', '2026-12-15');
const nota = (id: string, letra: number, tipo = 'Ordinario', periodo = anterior): MateriaDocumento => ({
  id: `${id}-${periodo.id}`, asignatura_id: id, tipo_evaluacion: tipo, calificacion_final: letra,
  ciclo_id: periodo.id, ciclo: periodo, ciclo_legado: null,
  asignaturas: { nombre: `Asignatura ${id}`, clave_legado: id, creditos: 6, numero_periodo: 1,
    clasificacion_clave: '263', clasificacion_nombre: 'Obligatoria' },
});
const ingles = nota('ing', 10);
ingles.asignaturas = { ...ingles.asignaturas, nombre: 'Inglés I', clasificacion_clave: '266', clasificacion_nombre: 'Complementaria' };
const expediente: ExpedienteDocumento = {
  alumno: { id: 'estudiante', nombre_completo: 'Alumno de Prueba', matricula: 'CUOM-001', curp: 'CURP-DE-PRUEBA',
    grado_actual: '2DO', turno: 'MATUTINO', ciclo_ultima_asignacion_grado: 'actual' },
  programa: { id: 'programa', plan_id: 'plan', estatus: 'CURSANDO', es_vigente: true,
    plan: { nombre: 'Plan de prueba', tipo_periodo: 'Semestral', clave_legado: '2026-P', modalidad: 'ESCOLARIZADA',
      creditos_obligatorios: 180, total_asignaturas: 30, total_periodos: 6, rvoe: '123456', fecha_rvoe: '2020-01-02',
      carrera: { nombre: 'Pedagogía', clave: 'PED', nivel_educativo: 'Licenciatura', calificacion_minima_aprobatoria: 6 } } },
  materias: [nota('A', 5), nota('A', 8, 'EXTRAORDINARIO_1', actual), nota('B', -555), ingles, nota('C', 9)],
  inscripciones: [
    { ciclo: actual, grado: '2DO', turno: 'MATUTINO', origen: 'Inscripción confirmada' },
    { ciclo: anterior, grado: '1ER', turno: 'MATUTINO', origen: 'Grupo asignado' },
  ],
};
const contexto = { calendario: null, eventos: [], ambiguo: false, tramiteEnCurso: null };

test('los tres formatos solo conservan el nombre base con su selección exacta', () => {
  for (const formato of ['estandar', 'especial', 'egreso'] as const) {
    const campos = camposPredeterminados(formato);
    assert.equal(campos.size, formato === 'especial' ? 13 : 9);
    assert.match(nombreConstancia(formato, campos), /estándar|especial/);
    campos.delete('nombre');
    assert.equal(nombreConstancia(formato, campos), 'Constancia personalizada');
    campos.add('nombre');
    assert.match(nombreConstancia(formato, campos), /estándar|especial/);
    campos.add(formato === 'egreso' ? 'tramite' : 'horario');
    assert.equal(nombreConstancia(formato, campos), 'Constancia personalizada');
  }
});

test('el historial conserva ciclo y nota de acreditación, y el ordinario reprobado solo aparece en la versión del alumno', () => {
  const alumno = prepararHistorial(expediente);
  const dgp = prepararHistorial(expediente, true);
  assert.equal(alumno.filas.length, 4);
  assert.equal(dgp.filas.length, 3);
  assert.equal(alumno.creditos, 12);
  assert.equal(alumno.promedio, '5.66');
  assert.equal(dgp.promedio, '8.50');
  const acreditada = dgp.filas.find(fila => fila.asignatura_id === 'A')!;
  assert.equal(cicloMateria(acreditada), '2026-2');
  assert.equal(observacionMateria(acreditada), 'Extraordinario');
});

test('la constancia activa toma el grado, ciclo y turno de la inscripción elegida', () => {
  assert.deepEqual(ciclosParaConstancia(expediente, '2026-12-08').map(i => i.ciclo.id), ['actual']);
  const campos = camposPredeterminados('estandar');
  const preparado = prepararConstancia(expediente, 'estandar', campos, expediente.inscripciones[0], contexto);
  assert.deepEqual(preparado.pendientes, []);
  assert.match(preparado.parrafos.join(' '), /2DO semestre.*Pedagogía.*123456.*02\/01\/2020.*2026-2.*MATUTINO/);
  const sinCiclo = prepararConstancia(expediente, 'estandar', campos, undefined, contexto);
  assert.ok(sinCiclo.pendientes.includes('Ciclo escolar inscrito'));
});

test('las cláusulas de periodo anterior, RVOE y promedio son independientes', () => {
  const preparado = prepararConstancia(expediente, 'estandar', new Set(['fechaRvoe', 'promedioAnterior']),
    expediente.inscripciones[0], contexto);
  assert.deepEqual(preparado.pendientes, []);
  const texto = preparado.parrafos.join(' ');
  assert.match(texto, /Reconocimiento de Validez Oficial de Estudios de la S.E.P. de fecha 02\/01\/2020/);
  assert.match(texto, /promedio de 4.66 en el ciclo escolar 2026-1/);
  assert.doesNotMatch(texto, /1ER semestre|123456|Alumno de Prueba/);
});

test('egreso inicia con avance académico, sin ciclo activo y sin afirmar un trámite ausente', () => {
  const egresado = { ...expediente, programa: { ...expediente.programa, estatus: 'EGRESADO' } };
  const campos = camposPredeterminados('egreso');
  const preparado = prepararConstancia(egresado, 'egreso', campos, undefined, contexto);
  assert.deepEqual(preparado.pendientes, []);
  assert.match(preparado.parrafos.join(' '), /EGRESADO.*6 semestres.*12 créditos cubiertos/);
  campos.add('tramite');
  assert.ok(prepararConstancia(egresado, 'egreso', campos, undefined, { ...contexto, tramiteEnCurso: false })
    .pendientes.includes('Proceso de titulación en curso'));
});

test('las vacaciones usan eventos identificados y no desplazan festivos a vacaciones', () => {
  const evento = (nombre: string, inicio: string, fin: string, tipo = 'VACACIONES'): EventoAcademico => ({
    id: nombre, calendario_id: 'cal', nombre, tipo, fecha_inicio: inicio, fecha_fin: fin, color: '', suspende_clases: true,
  });
  const dias = [
    evento('Semana Santa', '2026-04-01', '2026-04-12'),
    evento('Vacaciones intersemestrales', '2026-06-21', '2026-07-18'),
    evento('Puente', '2026-05-01', '2026-05-01', 'FESTIVO'),
  ];
  const resultado = vacacionesDocumento(dias, anterior.fecha_inicio, anterior.fecha_termino);
  assert.match(resultado.intermedio, /abril/);
  assert.match(resultado.intersemestral, /junio.*julio/);
  assert.equal(resultado.motivoIntermedio, 'Semana Santa');
  assert.equal(resultado.sinClasificar, false);
  assert.match(vacacionesDocumento([evento('Vacaciones', '2026-04-01', '2026-04-12')],
    anterior.fecha_inicio, anterior.fecha_termino).intermedio, /abril/);
  assert.equal(vacacionesDocumento([evento('Vacaciones', '2026-06-15', '2026-06-23')],
    anterior.fecha_inicio, anterior.fecha_termino).sinClasificar, true);
});

test('la versión completa conserva los bloques y conectores de la propuesta institucional', () => {
  const campos = camposPredeterminados('especial');
  for (const opcion of ['horario', 'anterior', 'promedioAnterior', 'promedio', 'creditos'] as const) campos.add(opcion);
  const vacaciones = (nombre: string, inicio: string, fin: string): EventoAcademico => ({
    id: nombre, calendario_id: 'cal', nombre, tipo: 'VACACIONES', fecha_inicio: inicio, fecha_fin: fin, color: '', suspende_clases: true,
  });
  const resultado = prepararConstancia(expediente, 'especial', campos, expediente.inscripciones[0], {
    ...contexto, calendario: { id: 'cal', nombre: 'Calendario', ciclo_id: actual.id, modalidad: 'ESCOLARIZADA',
      tipo_periodo: 'Semestral', fecha_inicio: '2026-08-01', fecha_fin: '2026-12-15', turnos: ['MATUTINO'], plan_ids: ['plan'] },
    eventos: [vacaciones('Vacaciones de diciembre', '2026-12-01', '2026-12-04'),
      vacaciones('Vacaciones intersemestrales', '2026-12-16', '2027-01-03')],
  });
  assert.deepEqual(resultado.pendientes, []);
  assert.equal(resultado.parrafos.length, 4);
  assert.match(resultado.parrafos[0], /Hago de su conocimiento que el\(la\) alumno\(a\) Alumno de Prueba, con número de matrícula CUOM-001, cuenta con estatus ACTIVO y se encuentra inscrito\(a\) en el 2DO semestre de la Licenciatura en Pedagogía.*correspondiente al ciclo escolar 2026-2, en el turno MATUTINO, en un horario de lunes a viernes/);
  assert.match(resultado.parrafos[1], /Dicho semestre inicia el .* y concluye el .* Cabe mencionar que el plan de estudios consta de 6 semestres\./);
  assert.match(resultado.parrafos[2], /Asimismo, se hace constar.*obteniendo un promedio de 4.66.*A la fecha, registra un promedio general acumulado.*cuenta con 12 créditos cubiertos/);
  assert.match(resultado.parrafos[3], /De acuerdo con el calendario escolar vigente, el periodo vacacional intermedio \(decembrino\).*periodo vacacional intersemestral/);
});

test('la URL pública incluye solo el código aleatorio y la ficha reconoce los tipos permitidos', () => {
  const codigo = '97d176ed-f890-46ac-873f-0f397c428024';
  assert.equal(codigoExpedicionValido(codigo), true);
  assert.equal(referenciaExpedicion(codigo), '97D1-76ED-8024');
  assert.equal(direccionVerificacion('https://ejemplo.test/?alumno=interno#/reportes-escolares', codigo),
    `https://ejemplo.test/#/validar-documento/${codigo}`);
  assert.throws(() => direccionVerificacion('https://ejemplo.test/', 'matricula-interna'));
  const respuesta = { tipo: 'ESPECIAL', folio: 'CO-001', fecha_expedicion: '2026-12-08', vigente: true };
  assert.equal(esValidezExpedicion(respuesta), true);
  assert.equal(esValidezExpedicion({ ...respuesta, tipo: 'HISTORIAL_DGP' }), false);
});
