import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acreditacionesUnicas, evaluacionesParaBoleta } from '../src/calificaciones/lectura';

const intento = (tipo_evaluacion: string, calificacion_final: number, ciclo_id = 'ciclo1', asignatura_id = 'materia1') =>
  ({ alumno_id: 'alumno1', asignatura_id, ciclo_id, tipo_evaluacion, calificacion_final });

test('la boleta conserva la nota de curso aunque haya extraordinarios del mismo ciclo', () => {
  const ordinario = intento('ORDINARIO', 5);
  const extraordinario = intento('EXTRAORDINARIO_1', 9);
  const recursamiento = intento('RECURSAMIENTO', 8, 'ciclo2');
  const sinOrdinario = intento('Extraordinario', 7, 'ciclo1', 'materia2');
  assert.deepEqual(evaluacionesParaBoleta([extraordinario, ordinario, recursamiento, sinOrdinario]),
    [ordinario, recursamiento, sinOrdinario]);
});

test('la certificación cuenta una acreditación por materia y retiene el intento fuente', () => {
  const extraordinario = intento('EXTRAORDINARIO_2', 9);
  const otraMateria = intento('ORDINARIO', 10, 'ciclo2', 'materia2');
  assert.deepEqual(acreditacionesUnicas([
    intento('ORDINARIO', -555), intento('EXTRAORDINARIO_1', 5), extraordinario,
    intento('RECURSAMIENTO', 8, 'ciclo2'), otraMateria,
  ], 6), [extraordinario, otraMateria]);
});

test('un extraordinario vinculado en otro ciclo no crea una boleta para ese ciclo', () => {
  const curso = intento('ORDINARIO', 5);
  const extraordinario = { ...intento('EXTRAORDINARIO_1', 9, 'ciclo2'), inscripcion_origen_id: 'ordinario-previo' };
  assert.deepEqual(evaluacionesParaBoleta([curso, extraordinario]), [curso]);
  assert.deepEqual(acreditacionesUnicas([curso, extraordinario], 6), [extraordinario]);
});
