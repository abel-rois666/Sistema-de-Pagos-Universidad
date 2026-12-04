import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  cambiarMedioSeleccionado, esMedioConocimientoEscuela, esSeleccionMediosValida,
  MEDIO_NO_ESPECIFICO, MEDIOS_CONOCIMIENTO_ESCUELA,
} from '../src/utils/medioConocimientoEscuela';

test('el selector y la restricción de Supabase admiten las mismas claves', () => {
  const claves = MEDIOS_CONOCIMIENTO_ESCUELA.map(opcion => opcion.value);
  assert.equal(new Set(claves).size, 11);
  assert.ok(claves.every(esMedioConocimientoEscuela));
  assert.equal(esMedioConocimientoEscuela(''), false);
  assert.equal(esMedioConocimientoEscuela('TIKTOK_YOUTUBE'), false);

  for (const ruta of [
    'supabase/migrations/20261203120000_medios_conocimiento_escuela_multiples.sql',
    'db_schema.sql',
  ]) {
    const sql = readFileSync(ruta, 'utf8');
    const restriccion = sql.match(/p_medios\s+<@\s+array\[([^\]]+)\]/i);
    assert.ok(restriccion, ruta);
    const clavesSql = [...restriccion[1].matchAll(/'([A-Z_]+)'/g)].map(([, clave]) => clave);
    assert.deepEqual(clavesSql.sort(), [...claves].sort(), ruta);
  }
});

test('No especificó sustituye lo marcado y bloquea otros medios hasta desmarcarlo', () => {
  const inicial = cambiarMedioSeleccionado(['FACEBOOK'], 'YOUTUBE', true);
  assert.deepEqual(inicial, ['FACEBOOK', 'YOUTUBE']);
  const exclusivo = cambiarMedioSeleccionado(inicial, MEDIO_NO_ESPECIFICO, true);
  assert.deepEqual(exclusivo, [MEDIO_NO_ESPECIFICO]);
  assert.deepEqual(cambiarMedioSeleccionado(exclusivo, 'FACEBOOK', true), exclusivo);
  const vacio = cambiarMedioSeleccionado(exclusivo, MEDIO_NO_ESPECIFICO, false);
  assert.deepEqual(vacio, []);
  assert.deepEqual(cambiarMedioSeleccionado(vacio, 'YOUTUBE', true), ['YOUTUBE']);
});

test('el guardado distingue ausencia, No especificó y varias respuestas válidas', () => {
  assert.equal(esSeleccionMediosValida([]), true);
  assert.equal(esSeleccionMediosValida([MEDIO_NO_ESPECIFICO]), true);
  assert.equal(esSeleccionMediosValida(['FACEBOOK', 'YOUTUBE']), true);
  assert.equal(esSeleccionMediosValida([MEDIO_NO_ESPECIFICO, 'FACEBOOK']), false);
  assert.equal(esSeleccionMediosValida(['FACEBOOK', 'FACEBOOK']), false);
  assert.equal(esSeleccionMediosValida(['OTRO']), false);
});
