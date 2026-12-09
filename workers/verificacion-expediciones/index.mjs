const CODIGO = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIPOS = new Set(['ESTANDAR', 'ESPECIAL', 'PERSONALIZADA', 'HISTORIAL_ALUMNO']);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ACCION_TURNSTILE = 'verificar_expedicion';
const DIA_LOCAL = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' });

function respuesta(datos, status = 200, extra = {}) {
  return Response.json(datos, {
    status,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

function falloTemporal(etapa, estadoServicio) {
  console.warn('Fallo temporal de verificación de expediciones', { etapa, estadoServicio });
  return respuesta({ error: 'temporal' }, 503);
}

async function leerConsulta(request) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get('Content-Type') || '') || !request.body) return null;
  const lector = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0;
  let texto = '';
  try {
    for (;;) {
      const { value, done } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > 4096) {
        await lector.cancel().catch(() => {});
        return null;
      }
      texto += decoder.decode(value, { stream: true });
    }
    const datos = JSON.parse(texto + decoder.decode());
    if (!datos || typeof datos.codigo !== 'string' || !CODIGO.test(datos.codigo)) return null;
    if (datos.token !== undefined && (typeof datos.token !== 'string' || datos.token.length > 2048)) return null;
    return datos;
  } catch {
    return null;
  } finally {
    lector.releaseLock();
  }
}

async function validarTurnstile(env, token, ip, host, consultar) {
  const respuesta = await consultar('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(3000),
  });
  if (!respuesta.ok) throw new Error('Turnstile no disponible.');
  const datos = await respuesta.json();
  return datos.success === true && datos.hostname === host && datos.action === ACCION_TURNSTILE;
}

function resultadoPublico(fila) {
  if (!fila || !TIPOS.has(fila.tipo) || typeof fila.vigente !== 'boolean' ||
    typeof fila.fecha_expedicion !== 'string' || !FECHA.test(fila.fecha_expedicion) ||
    !(fila.folio === null || typeof fila.folio === 'string')) return null;
  const texto = valor => typeof valor === 'string' && valor.trim() ? valor : null;
  return { tipo: fila.tipo, folio: fila.folio, fecha_expedicion: fila.fecha_expedicion, vigente: fila.vigente,
    nombre_completo: texto(fila.nombre_completo), matricula: texto(fila.matricula), licenciatura: texto(fila.licenciatura) };
}

export async function verificar(request, env, consultar = fetch) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/verificar-documento') return respuesta({ error: 'ruta' }, 404);
  if (request.method !== 'POST') return respuesta({ error: 'metodo' }, 405, { Allow: 'POST' });
  let etapa = 'límite por IP';
  try {
    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip) return falloTemporal('IP de Cloudflare ausente');
    if (!env.SUPABASE_SERVER_KEY) return falloTemporal('secreto de Supabase ausente');
    if (!env.SUPABASE_URL) return falloTemporal('URL de Supabase ausente');
    const origen = request.headers.get('Origin');
    if (origen && origen !== url.origin) return respuesta({ error: 'origen' }, 403);
    const normal = await env.LIMITE_IP.limit({ key: ip });
    const datos = await leerConsulta(request);
    if (!datos) return respuesta({ error: 'codigo' }, 400);
    if (!normal.success) {
      const espera = { 'Retry-After': '60' };
      if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET) return respuesta({ error: 'frecuencia' }, 429, espera);
      if (!datos.token) return respuesta({ error: 'desafio', siteKey: env.TURNSTILE_SITE_KEY }, 429, espera);
      etapa = 'límite de desafíos';
      const intento = await env.LIMITE_DESAFIOS.limit({ key: ip });
      if (!intento.success) return respuesta({ error: 'frecuencia' }, 429, espera);
      etapa = 'validación de Turnstile';
      if (!await validarTurnstile(env, datos.token, ip, url.hostname, consultar)) {
        return respuesta({ error: 'desafio', siteKey: env.TURNSTILE_SITE_KEY }, 429, espera);
      }
    }

    etapa = 'URL de Supabase inválida';
    const base = new URL(env.SUPABASE_URL);
    if (base.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/i.test(base.hostname)) {
      return falloTemporal(etapa);
    }
    etapa = 'contador diario de Cloudflare';
    const presupuesto = env.PRESUPUESTO.get(env.PRESUPUESTO.idFromName('expediciones'));
    const cuota = await presupuesto.fetch(new Request('https://presupuesto.internal/', { method: 'POST' }));
    if (cuota.status === 429) return respuesta({ error: 'presupuesto' }, 503);
    if (!cuota.ok) return falloTemporal(etapa, cuota.status);

    etapa = 'solicitud a Supabase';
    const endpoint = new URL('/rest/v1/rpc/consultar_expedicion_academica_protegida', base);
    const clave = env.SUPABASE_SERVER_KEY;
    const headers = { apikey: clave, 'Content-Type': 'application/json' };
    if (clave.startsWith('eyJ') && clave.split('.').length === 3) headers.Authorization = `Bearer ${clave}`;
    const backend = await consultar(endpoint, {
      method: 'POST', headers, body: JSON.stringify({ p_codigo: datos.codigo.toLowerCase() }),
      // Rechaza las respuestas 3xx sin reenviar la clave a otro destino.
      signal: AbortSignal.timeout(6000), redirect: 'manual',
    });
    if (!backend.ok) return falloTemporal(etapa, backend.status);
    etapa = 'formato de respuesta de Supabase';
    const filas = await backend.json();
    if (!Array.isArray(filas)) return falloTemporal(etapa, backend.status);
    if (!filas.length) return respuesta({ registro: null });
    const registro = filas.length === 1 ? resultadoPublico(filas[0]) : null;
    return registro ? respuesta({ registro }) : falloTemporal(etapa, backend.status);
  } catch {
    return falloTemporal(etapa);
  }
}

export class PresupuestoVerificacion {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS consumo (id INTEGER PRIMARY KEY, fecha TEXT NOT NULL, total INTEGER NOT NULL)');
  }

  fetch(request) {
    if (request.method !== 'POST') return respuesta({ error: 'metodo' }, 405);
    const maximo = Number(this.env.TOPE_DIARIO);
    const aviso = Number(this.env.AVISO_DIARIO);
    if (!Number.isSafeInteger(maximo) || maximo < 1 || !Number.isSafeInteger(aviso) || aviso < 1 || aviso > maximo) {
      return respuesta({ error: 'configuracion' }, 503);
    }
    const fecha = DIA_LOCAL.format(new Date());
    const nuevo = this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const [fila] = sql.exec('SELECT fecha, total FROM consumo WHERE id = 1').toArray();
      const anterior = fila?.fecha === fecha ? fila.total : 0;
      if (anterior >= maximo) return null;
      sql.exec('INSERT INTO consumo VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET fecha = excluded.fecha, total = excluded.total',
        fecha, anterior + 1);
      return anterior + 1;
    });
    if (nuevo === null) return respuesta({ error: 'presupuesto' }, 429);
    if (nuevo === aviso || nuevo === maximo) console.warn('Umbral de verificación de expediciones', { fecha, consultas: nuevo });
    return respuesta({ autorizado: true });
  }
}

export default { fetch(request, env) { return verificar(request, env); } };
