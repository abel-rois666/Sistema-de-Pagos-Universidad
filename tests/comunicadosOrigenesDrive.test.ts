import assert from 'node:assert/strict';
import test from 'node:test';
import { configurarOrigenesDrive } from '../supabase/functions/comunicados-drive/origenes.ts';

const cobranza = 'https://cobranza.cuom.edu.mx';
const gestion = 'https://gestion.cuom.edu.mx';
const nonce = 'a'.repeat(43);

test('CORS permite únicamente el origen exacto de Cobranza o Gestión', () => {
  const origenes = configurarOrigenesDrive(`${cobranza}/`, gestion);
  for (const origen of [cobranza, gestion]) {
    assert.equal(origenes.permite(origen), true);
    const cabeceras = origenes.cabeceras(origen);
    assert.equal(cabeceras.get('Access-Control-Allow-Origin'), origen);
    assert.equal(cabeceras.get('Vary'), 'Origin');
    assert.equal(cabeceras.get('Cache-Control'), 'no-store');
  }
  for (const origen of [`${gestion}.example.org`, `${gestion}/ruta`, 'null', '']) {
    assert.equal(origenes.permite(origen), false);
    assert.equal(origenes.cabeceras(origen).has('Access-Control-Allow-Origin'), false);
  }
  assert.equal(origenes.cabeceras(null).has('Access-Control-Allow-Origin'), false);
});

test('los estados OAuth conservan Cobranza como retorno legado y vinculan Gestión al estado', () => {
  const origenes = configurarOrigenesDrive(cobranza, gestion);
  assert.equal(origenes.crearEstado(nonce, cobranza), nonce);
  assert.equal(origenes.crearEstado(nonce, null), nonce);
  assert.equal(origenes.origenDeEstado(nonce), cobranza);
  const estadoGestion = origenes.crearEstado(nonce, gestion);
  assert.notEqual(estadoGestion, nonce);
  assert.equal(origenes.origenDeEstado(estadoGestion), gestion);
  assert.equal(origenes.origenDeEstado(`${nonce}|https://externo.example.org`), null);
  assert.equal(origenes.origenDeEstado('estado-invalido'), null);
  assert.equal(configurarOrigenesDrive(cobranza, '').origenDeEstado(estadoGestion), null);
});

test('una configuración adicional inválida conserva el origen principal', () => {
  for (const adicional of ['', '*', 'null', `${gestion}/ruta`, `${gestion}?param=valor`, `${gestion}#ruta`]) {
    const origenes = configurarOrigenesDrive(cobranza, adicional);
    assert.equal(origenes.origenPrincipal, cobranza);
    assert.equal(origenes.permite(gestion), false);
  }
  assert.equal(configurarOrigenesDrive('http://localhost:3000', '').permite('http://localhost:3000'), true);
});
