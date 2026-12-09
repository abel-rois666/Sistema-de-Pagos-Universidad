import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { PresupuestoVerificacion, verificar } from '../workers/verificacion-expediciones/index.mjs';

const codigo = '97d176ed-f890-46ac-873f-0f397c428024';
const origen = 'https://institucion.test';
function consulta(datos: object, ip = '192.0.2.1') {
  return new Request(`${origen}/api/verificar-documento`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origen, 'CF-Connecting-IP': ip },
    body: JSON.stringify(datos),
  });
}

function escenario(limite = 3) {
  const db = new DatabaseSync(':memory:');
  const storage = {
    sql: { exec(sentencia: string, ...params: (string | number)[]) {
      const stmt = db.prepare(sentencia);
      if (sentencia.startsWith('SELECT')) return { toArray: () => stmt.all(...params) };
      stmt.run(...params);
    } },
    transactionSync<T>(trabajo: () => T) {
      db.exec('BEGIN');
      try { const resultado = trabajo(); db.exec('COMMIT'); return resultado; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  const contador = new PresupuestoVerificacion({ storage }, { AVISO_DIARIO: '1', TOPE_DIARIO: String(limite) });
  const env = {
    SUPABASE_URL: 'https://proyectoficticio.supabase.co',
    SUPABASE_SERVER_KEY: 'sb_secret_ficticia',
    TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET: '',
    LIMITE_IP: { limit: async (_entrada?: { key: string }) => ({ success: true }) },
    LIMITE_DESAFIOS: { limit: async (_entrada?: { key: string }) => ({ success: true }) },
    PRESUPUESTO: { idFromName: (nombre: string) => nombre, get: () => contador },
  };
  return { env, db };
}

test('el presupuesto global frena solicitudes de distintas IP antes de Supabase', async t => {
  const { env, db } = escenario(2);
  t.after(() => db.close());
  let llamadas = 0;
  const origenDatos = async (url: URL, opciones: RequestInit) => {
    llamadas++;
    assert.equal(url.pathname, '/rest/v1/rpc/consultar_expedicion_academica_protegida');
    assert.equal((opciones.headers as Record<string, string>).apikey, 'sb_secret_ficticia');
    assert.equal(opciones.redirect, 'manual');
    assert.deepEqual(JSON.parse(String(opciones.body)), { p_codigo: codigo });
    return Response.json([]);
  };
  const respuestas = await Promise.all(['192.0.2.1', '192.0.2.2', '192.0.2.3'].map(ip =>
    verificar(consulta({ codigo }, ip), env, origenDatos)));
  assert.deepEqual(respuestas.map(respuesta => respuesta.status).sort(), [200, 200, 503]);
  assert.equal(llamadas, 2);
  const agotada = respuestas.find(respuesta => respuesta.status === 503)!;
  assert.deepEqual(await agotada.json(), { error: 'presupuesto' });
  db.exec("UPDATE consumo SET fecha = '2000-01-01'");
  assert.equal((await verificar(consulta({ codigo }), env, origenDatos)).status, 200);
});

test('el formato inválido, el exceso por IP y un desafío rechazado evitan la consulta', async t => {
  const { env, db } = escenario();
  t.after(() => db.close());
  const nunca = async (): Promise<Response> => { assert.fail('Supabase no debe recibir la petición'); };
  assert.equal((await verificar(consulta({ codigo: 'inválido' }), env, nunca)).status, 400);
  env.LIMITE_IP.limit = async () => ({ success: false });
  const limitada = await verificar(consulta({ codigo }), env, nunca);
  assert.equal(limitada.status, 429);
  assert.equal(limitada.headers.get('Retry-After'), '60');
  env.TURNSTILE_SITE_KEY = 'clave-widget';
  env.TURNSTILE_SECRET = 'secreto-ficticio';
  assert.deepEqual(await (await verificar(consulta({ codigo }), env, nunca)).json(), {
    error: 'desafio', siteKey: 'clave-widget',
  });
  const rechazada = await verificar(consulta({ codigo, token: 'token' }), env, async (url: string) => {
    assert.match(url, /turnstile\/v0\/siteverify$/);
    return Response.json({ success: true, hostname: 'otro.test', action: 'verificar_expedicion' });
  });
  assert.equal(rechazada.status, 429);
  assert.equal(db.prepare('SELECT count(*) AS total FROM consumo').get()?.total, 0);
});

test('un desafío aceptado devuelve solo los campos públicos y evita caché', async t => {
  const { env, db } = escenario();
  t.after(() => db.close());
  env.LIMITE_IP.limit = async () => ({ success: false });
  env.TURNSTILE_SITE_KEY = 'clave-widget';
  env.TURNSTILE_SECRET = 'secreto-ficticio';
  const registro = { tipo: 'ESTANDAR', folio: 'CE-001', fecha_expedicion: '2026-12-09', vigente: false,
    nombre_completo: 'Estudiante ficticio', matricula: 'CUOM-01', licenciatura: 'Pedagogía' };
  const resultado = await verificar(consulta({ codigo, token: 'token' }), env, async (url: URL | string) => {
    if (typeof url === 'string') return Response.json({
      success: true, hostname: 'institucion.test', action: 'verificar_expedicion',
    });
    return Response.json([{ ...registro, url_pdf: 'privada', curp: 'reservada' }]);
  });
  assert.equal(resultado.status, 200);
  assert.equal(resultado.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await resultado.json(), { registro });
});

test('los fallos se distinguen en Cloudflare sin exponer datos en el registro ni en la respuesta', async t => {
  const { env, db } = escenario();
  t.after(() => db.close());
  const avisos = t.mock.method(console, 'warn', () => {});
  let llamadas = 0;
  const supabase = async () => {
    llamadas++;
    return Response.json({ message: `Datos no publicables ${codigo} ${env.SUPABASE_SERVER_KEY}` }, { status: 401 });
  };

  const sinSecreto = await verificar(consulta({ codigo }), { ...env, SUPABASE_SERVER_KEY: '' }, supabase);
  const contadorInaccesible = await verificar(consulta({ codigo }), {
    ...env,
    PRESUPUESTO: { ...env.PRESUPUESTO, get: () => { throw new Error(`Detalle reservado ${codigo}`); } },
  }, supabase);
  const rechazo = await verificar(consulta({ codigo }), env, supabase);
  const redireccion = await verificar(consulta({ codigo }), env, async () =>
    Response.redirect('https://otro.test', 307));

  assert.equal(llamadas, 1);
  for (const respuesta of [sinSecreto, contadorInaccesible, rechazo, redireccion]) {
    assert.equal(respuesta.status, 503);
    assert.deepEqual(await respuesta.json(), { error: 'temporal' });
  }
  assert.deepEqual(avisos.mock.calls.filter(llamada => llamada.arguments[0] === 'Fallo temporal de verificación de expediciones')
    .map(llamada => llamada.arguments[1]), [
    { etapa: 'secreto de Supabase ausente', estadoServicio: undefined },
    { etapa: 'contador diario de Cloudflare', estadoServicio: undefined },
    { etapa: 'solicitud a Supabase', estadoServicio: 401 },
    { etapa: 'solicitud a Supabase', estadoServicio: 307 },
  ]);
});
