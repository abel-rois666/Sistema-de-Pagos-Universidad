// @ts-ignore Deno resuelve el cliente en la Edge Function.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const BUCKET = 'expediciones-academicas';
const LIMITE_PDF = 5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODIGO = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TIPOS = new Set(['ESTANDAR', 'ESPECIAL', 'PERSONALIZADA', 'HISTORIAL_ALUMNO']);
const cabeceras = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'private, no-store',
};
const json = (cuerpo: unknown, status = 200) =>
  Response.json(cuerpo, { status, headers: cabeceras });
const fallo = (error: string, status: number) => json({ error }, status);

function cliente(url: string, clave: string, authorization?: string) {
  return createClient(url, clave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: authorization ? { headers: { Authorization: authorization } } : {},
  });
}

type Cliente = ReturnType<typeof cliente>;

async function secretoCorrecto(recibido: string | null, esperado: string | undefined) {
  if (!recibido || !esperado || esperado.length < 32 || recibido.length !== esperado.length) return false;
  const encoder = new TextEncoder();
  const hashes = await Promise.all([recibido, esperado].map(s => crypto.subtle.digest('SHA-256', encoder.encode(s))));
  const [a, b] = hashes.map(hash => new Uint8Array(hash));
  return a.reduce((diferencia, byte, i) => diferencia | (byte ^ b[i]), 0) === 0;
}

async function depurar(interno: Cliente) {
  const lote = await interno.rpc('tomar_archivos_expedicion_vencidos');
  if (lote.error) return fallo('No se pudo consultar el lote de archivos vencidos.', 503);
  const codigos: string[] = (lote.data || []).map((fila: { codigo: string }) => fila.codigo);
  if (!codigos.length) return json({ eliminados: 0 });
  if (!codigos.every(codigo => CODIGO.test(codigo))) return fallo('El lote contiene un identificador inválido.', 500);
  const borrado = await interno.storage.from(BUCKET).remove(codigos.map(codigo => `${codigo}.pdf`));
  if (borrado.error) return fallo('No se pudo confirmar el borrado en Storage.', 503);
  // PostgreSQL verifica la ausencia del objeto antes de retirar la reserva. Un fallo parcial se reintenta.
  const confirmacion = await interno.rpc('confirmar_purga_archivos_expedicion', { p_codigos: codigos });
  if (confirmacion.error || confirmacion.data !== codigos.length) {
    return json({ error: 'Quedaron archivos pendientes de depurar.', eliminados: confirmacion.data ?? 0 }, 503);
  }
  return json({ eliminados: confirmacion.data });
}

async function archivar(solicitud: Request, usuario: Cliente, interno: Cliente) {
  if (Number(solicitud.headers.get('content-length')) > LIMITE_PDF + 16384) {
    return fallo('El PDF supera el tamaño máximo permitido.', 413);
  }
  const datos = await solicitud.formData();
  const [codigo, alumno, programa, tipo, folio, fecha] = ['codigo', 'alumno', 'programa', 'tipo', 'folio', 'fecha']
    .map(campo => String(datos.get(campo) ?? ''));
  const identidadCruda = datos.get('identidad');
  let identidad: Record<string, unknown> | null = null;
  if (identidadCruda !== null) {
    if (typeof identidadCruda !== 'string' || identidadCruda.length > 2048) return fallo('Los datos de expedición no son válidos.', 400);
    try { identidad = JSON.parse(identidadCruda); }
    catch { return fallo('Los datos de expedición no son válidos.', 400); }
    if (!identidad || typeof identidad.nombre_completo !== 'string' || typeof identidad.licenciatura !== 'string'
      || !(identidad.matricula === null || typeof identidad.matricula === 'string')) {
      return fallo('Los datos de expedición no son válidos.', 400);
    }
  }
  const pdf = datos.get('pdf');
  if (!CODIGO.test(codigo) || !UUID.test(alumno) || !UUID.test(programa) || !TIPOS.has(tipo)
    || folio.length > 40 || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    || !(pdf instanceof File) || pdf.size < 5 || pdf.size > LIMITE_PDF || pdf.type !== 'application/pdf'
    || await pdf.slice(0, 5).text() !== '%PDF-') {
    return fallo('Comprueba la expedición y el archivo PDF.', 400);
  }
  const reserva = await usuario.rpc('reservar_archivo_expedicion', { p_codigo: codigo, p_programa: programa });
  if (reserva.error) {
    if (reserva.error.code === '42501') return fallo('Tu cuenta no puede archivar expediciones.', 403);
    return fallo(reserva.error.code === 'P0001' ? reserva.error.message : 'No se pudo reservar el archivo.', 409);
  }
  const subida = reserva.data ? null : await interno.storage.from(BUCKET)
    .upload(`${codigo}.pdf`, pdf, { contentType: 'application/pdf', cacheControl: '0', upsert: false });
  // Un reintento puede encontrar el PDF de la primera petición. La confirmación comprueba el objeto en ambos casos.
  const cierre = await usuario.rpc(identidad ? 'emitir_documento_academico_publicable' : 'emitir_documento_academico_archivado', {
    p_codigo: codigo, p_alumno: alumno, p_programa: programa, p_tipo: tipo, p_folio: folio, p_fecha: fecha,
    ...(identidad ? { p_identidad: { nombre_completo: identidad.nombre_completo, matricula: identidad.matricula,
      licenciatura: identidad.licenciatura } } : {}),
  });
  if (cierre.error) {
    if (cierre.error.code === '42501') return fallo('Tu cuenta no puede emitir documentos académicos.', 403);
    if (subida?.error) return fallo('No se pudo confirmar el archivo. Reintenta la expedición.', 503);
    return fallo(cierre.error.code === 'P0001' ? cierre.error.message : 'No se pudo confirmar la expedición.', 409);
  }
  if (!cierre.data?.[0]) return fallo('No se pudo confirmar la expedición.', 503);
  return json({ registro: cierre.data[0] });
}

async function descargar(payload: Record<string, unknown>, usuario: Cliente, interno: Cliente) {
  const { codigo, programa } = payload;
  if (typeof codigo !== 'string' || !CODIGO.test(codigo) || typeof programa !== 'string' || !UUID.test(programa)) {
    return fallo('La expedición o el programa no son válidos.', 400);
  }
  const permiso = await usuario.rpc('autorizar_reimpresion_expedicion', { p_codigo: codigo, p_programa: programa });
  if (permiso.error) {
    if (permiso.error.code === '42501') return fallo('Tu cuenta no puede reimprimir expediciones.', 403);
    return fallo('No se pudo consultar la disponibilidad del PDF.', 503);
  }
  if (permiso.data !== true) return fallo('El PDF ya no está disponible para reimpresión.', 404);
  const archivo = await interno.storage.from(BUCKET).download(`${codigo}.pdf`);
  if (archivo.error || !archivo.data) return fallo('No se pudo recuperar el PDF archivado.', 503);
  return new Response(archivo.data, {
    headers: { ...cabeceras, 'Content-Type': 'application/pdf', 'X-Content-Type-Options': 'nosniff' },
  });
}

Deno.serve(async solicitud => {
  if (solicitud.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras });
  if (solicitud.method !== 'POST') return fallo('Método no admitido.', 405);
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !servicio) return fallo('El servicio de archivo no está configurado.', 503);
  try {
    const formulario = solicitud.headers.get('content-type')?.startsWith('multipart/form-data');
    const payload = formulario ? null : await solicitud.json();
    if (payload?.accion === 'depurar') {
      if (!await secretoCorrecto(solicitud.headers.get('x-expediciones-cron'), Deno.env.get('EXPEDICIONES_CRON_SECRET'))) {
        return fallo('Acceso denegado.', 403);
      }
      return await depurar(cliente(url, servicio));
    }
    const autorizacion = solicitud.headers.get('Authorization');
    if (!autorizacion?.startsWith('Bearer ')) return fallo('Inicia sesión para continuar.', 401);
    const usuario = cliente(url, anon, autorizacion);
    const interno = cliente(url, servicio);
    if (formulario) return await archivar(solicitud, usuario, interno);
    if (payload?.accion === 'descargar') return await descargar(payload, usuario, interno);
    return fallo('Acción no admitida.', 400);
  } catch {
    return fallo('No se pudo procesar la petición del archivo.', 503);
  }
});
