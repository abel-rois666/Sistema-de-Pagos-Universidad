import assert from 'node:assert/strict';
import test from 'node:test';
import { asignaturasDelGrado, coincideAlumnoGrupo, coincideAlumnoMultigrado, compararAlumnosGrupo, ordenarAsignaturasGrupo, periodosDelPlan } from '../src/utils/nuevoGrupoUtils';
import type { AlumnoNuevoGrupo, AsignaturaNuevoGrupo } from '../src/utils/nuevoGrupoUtils';
import { opcionCatalogoGrado } from '../src/utils/formatUtils';

const materias: AsignaturaNuevoGrupo[] = [
  { id: 'a', nombre: 'Historia', clave_legado: 'H1', numero_periodo: 1, activo: true },
  { id: 'b', nombre: 'Derecho', clave_legado: 'D2', numero_periodo: 2, activo: true },
  { id: 'c', nombre: 'Ética', clave_legado: 'E1', numero_periodo: 1, activo: null },
  { id: 'd', nombre: 'Archivada', clave_legado: 'A3', numero_periodo: 3, activo: false },
  { id: 'e', nombre: 'Sin bloque', clave_legado: 'SB', numero_periodo: null, activo: true },
];

test('los grados provienen de materias vigentes y preseleccionan solo su periodo', () => {
  assert.deepEqual(periodosDelPlan(materias), [1, 2]);
  assert.deepEqual(asignaturasDelGrado(materias, 1), ['a', 'c']);
  assert.deepEqual(ordenarAsignaturasGrupo(materias, 2).map(item => item.id).slice(0, 1), ['b']);
});

test('la ficha reconoce el grado registrado aunque el catálogo use otra representación', () => {
  assert.equal(opcionCatalogoGrado('2', ['1ER', '2DO', '3ER']), '2DO');
  assert.equal(opcionCatalogoGrado('2DO', ['1', '2', '3']), '2');
  assert.equal(opcionCatalogoGrado('12VO', ['1ER', '2DO']), '12VO');
  assert.equal(opcionCatalogoGrado('', ['1ER', '2DO']), '');
});

test('se ordenan las materias por clave natural dentro de cada bloque y los alumnos por nombre', () => {
  const desordenadas = [
    { nombre: 'Primera por nombre', clave_legado: '0107', numero_periodo: 1 },
    { nombre: 'Otra', clave_legado: '0002', numero_periodo: 2 },
    { nombre: 'Segunda por nombre', clave_legado: '102', numero_periodo: 1 },
    { nombre: 'Última por nombre', clave_legado: '0101', numero_periodo: 1 },
  ];
  assert.deepEqual(ordenarAsignaturasGrupo(desordenadas, 1).map(a => a.clave_legado), ['0101', '102', '0107', '0002']);
  assert.deepEqual(ordenarAsignaturasGrupo(desordenadas, 2).map(a => a.clave_legado), ['0002', '0101', '102', '0107']);
  const alumnos = [
    { nombre_completo: 'ZAMORA', matricula: 'M1' },
    { nombre_completo: 'ÁLVAREZ', matricula: 'M10' },
    { nombre_completo: 'ALVAREZ', matricula: 'M2' },
  ];
  assert.deepEqual(alumnos.sort(compararAlumnosGrupo).map(a => a.matricula), ['M2', 'M10', 'M1']);
});

test('la sugerencia de alumnos exige estatus activo, carrera, grado y turno compatibles', () => {
  const alumno: AlumnoNuevoGrupo = {
    id: 'al', nombre_completo: 'ANA LÓPEZ', matricula: 'M1', licenciatura: 'Licenciatura en Pedagogía',
    grado_actual: '1ER', turno: 'Matutino', estatus: 'ACTIVO',
  };
  assert.equal(coincideAlumnoGrupo(alumno, 'Pedagogía', 1, 'Matutino'), true);
  assert.equal(coincideAlumnoGrupo({ ...alumno, estatus: 'BAJA' }, 'Pedagogía', 1, 'Matutino'), false);
  assert.equal(coincideAlumnoGrupo(alumno, 'Pedagogía', 2, 'Matutino'), false);
  assert.equal(coincideAlumnoGrupo(alumno, 'Pedagogía', 1, 'Vespertino'), false);
  assert.equal(coincideAlumnoGrupo(alumno, 'Derecho', 1, 'Matutino'), false);
});

test('el rango multigrado es inclusivo y exige el mismo plan vigente y turno', () => {
  const alumno: AlumnoNuevoGrupo = {
    id: 'al', nombre_completo: 'ANA LÓPEZ', matricula: 'M1', licenciatura: 'Pedagogía',
    grado_actual: '4TO', turno: 'Matutino', estatus: 'ACTIVO', planVigenteIds: ['plan-a'],
  };
  assert.equal(coincideAlumnoMultigrado(alumno, 'plan-a', 1, 4, 'Matutino'), true);
  assert.equal(coincideAlumnoMultigrado(alumno, 'plan-a', 1, 3, 'Matutino'), false);
  assert.equal(coincideAlumnoMultigrado(alumno, 'plan-b', 1, 4, 'Matutino'), false);
  assert.equal(coincideAlumnoMultigrado({ ...alumno, estatus: 'BAJA' }, 'plan-a', 1, 4, 'Matutino'), false);
  assert.equal(coincideAlumnoMultigrado(alumno, 'plan-a', 1, 4, 'Mixto'), false);
});
