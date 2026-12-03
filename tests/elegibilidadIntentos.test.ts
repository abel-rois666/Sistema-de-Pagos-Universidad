import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluarIntentos } from '../src/calificaciones/elegibilidadIntentos';

type Resultados = Parameters<typeof evaluarIntentos>[0];
const opciones = (finalOrdinaria: Resultados['finalOrdinaria'], extraordinarios: Resultados['extraordinarios'] = [], tieneRecursamiento = false) => {
  const { siguienteExtraordinario, permiteRecursamiento } = evaluarIntentos({ finalOrdinaria, extraordinarios, minimaAprobatoria: 6, tieneRecursamiento });
  return [siguienteExtraordinario, permiteRecursamiento];
};

test('el primer extraordinario requiere una final ordinaria guardada de 5 reprobatorio o NP', () => {
  assert.deepEqual(opciones(5), [1, false]);
  assert.deepEqual(opciones(-555), [1, true]);
  for (const nota of [null, 4, 6, 10]) assert.deepEqual(opciones(nota), [null, false]);
  assert.equal(evaluarIntentos({ finalOrdinaria: 5, extraordinarios: [], minimaAprobatoria: 5, tieneRecursamiento: false }).siguienteExtraordinario, null);
});

test('dos extraordinarios reprobados o un NP habilitan el recursamiento', () => {
  assert.deepEqual(opciones(5, [4]), [2, false]);
  assert.deepEqual(opciones(5, [4, 5]), [null, true]);
  assert.deepEqual(opciones(5, [-555]), [2, true]);
  assert.deepEqual(opciones(5, [4, -555]), [null, true]);
});

test('acreditar la materia o tener un recursamiento registrado cierra las nuevas opciones', () => {
  assert.deepEqual(opciones(-555, [6]), [null, false]);
  assert.deepEqual(opciones(5, [4, 6]), [null, false]);
  assert.deepEqual(opciones(-555, [], true), [null, false]);
});
