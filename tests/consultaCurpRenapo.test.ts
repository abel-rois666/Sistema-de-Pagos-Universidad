import assert from 'node:assert/strict';
import test from 'node:test';
import { consultarCurpRenapo, mensajeErrorCurp, motivoErrorCurp } from '../src/services/consultaCurpRenapo';

const curpFicticia = 'ZZZZ000000HNEZZZ00';
const consultar = () => consultarCurpRenapo(curpFicticia, 'clave-ficticia');

test('conserva la CURP oficial y los datos demográficos devueltos por el proveedor', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    data: { curp: curpFicticia.toLowerCase(), primerApellido: 'Prueba', nombres: 'Caso' },
  }));
  assert.deepEqual(await consultar(), { curpOficial: curpFicticia, ap1API: 'Prueba', nombreAPI: 'Caso' });
});

test('reconoce la ausencia explícita de CURP, incluso en una respuesta HTTP 404', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: true, message: 'No se encontró la CURP en RENAPO',
  }, { status: 404 }));
  await assert.rejects(consultar(), error => motivoErrorCurp(error) === 'no_encontrada');
});

test('un 404 genérico, un fallo del proveedor o una respuesta vacía quedan sin confirmar', async t => {
  const respuestas = [
    Response.json({ message: 'Route not found' }, { status: 404 }),
    Response.json({ error: true, message: 'Servicio indisponible' }),
    new Response('Service Unavailable', { status: 503 }),
    Response.json({}),
    Response.json({ curp: 'ERROR' }),
  ];
  t.mock.method(globalThis, 'fetch', async () => respuestas.shift()!);
  for (let pendientes = respuestas.length; pendientes > 0; pendientes--) {
    await assert.rejects(consultar(), error => motivoErrorCurp(error) === 'servicio');
  }
});

test('distingue un fallo de conexión de una confirmación negativa', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(consultar(), error => motivoErrorCurp(error) === 'conexion');
  assert.match(mensajeErrorCurp('conexion')!, /conectar/);
  assert.match(mensajeErrorCurp('no_encontrada')!, /no encontrada/);
});

test('distingue el límite de tiempo del navegador y el del gateway', async t => {
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    assert.equal(ms, 10_000);
    return AbortSignal.abort(new DOMException('signal timed out', 'TimeoutError'));
  });
  const fetchCurp = t.mock.method(globalThis, 'fetch', async () => {
    throw new DOMException('signal timed out', 'TimeoutError');
  });
  await assert.rejects(consultar(), error => motivoErrorCurp(error) === 'tiempo_agotado');
  fetchCurp.mock.mockImplementation(async () => new Response(null, { status: 504 }));
  await assert.rejects(consultar(), error => motivoErrorCurp(error) === 'tiempo_agotado');
  assert.match(mensajeErrorCurp('tiempo_agotado')!, /tiempo de espera/);
});
