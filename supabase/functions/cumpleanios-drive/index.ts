// Edge Function: cumpleanios-drive
// Autocontenida (sin imports relativos locales) para despliegue por CLI o Dashboard.
// Almacena los diseños exclusivamente en Google Drive (0 MB en Supabase Storage):
//   "Comunidad Universitaria - Cumpleaños / {ANIO} / {MES}"
// Reutiliza la cuenta operativa institucional (comunicados_drive_conexion) y sirve
// la vista previa autenticada como data URL base64 para evitar CORS.
// Soporta estado_drive, subir_diseno (reemplazo limpio), eliminar_diseno (papelera
// de Drive solo para SUBIDA_DIRECTA), marcar_check_entregado, habilitar_enlace,
// revocar_enlace y obtener_imagen_firmada.
//
// @ts-ignore Deno resuelve el módulo al desplegar.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

function normalizarOrigen(configurado: string): string | null {
  const origen = configurado.trim().replace(/\/$/, '');
  if (!origen) return null;
  try {
    const url = new URL(origen);
    if (url.origin === origen && (url.protocol === 'https:' || url.protocol === 'http:')) {
      return origen;
    }
  } catch {
    // Una configuración inválida no autoriza ningún origen.
  }
  return null;
}

function configurarOrigenesDrive(principal: string, adicionales: string, desarrollo: string) {
  const permitidos = new Set<string>();
  const principalNorm = normalizarOrigen(principal);
  if (principalNorm) permitidos.add(principalNorm);
  for (const parte of adicionales.split(',')) {
    const norm = normalizarOrigen(parte);
    if (norm) permitidos.add(norm);
  }
  const devNorm = normalizarOrigen(desarrollo);
  if (devNorm) permitidos.add(devNorm);

  const permite = (origen: string): boolean => permitidos.has(origen);
  return {
    permite,
    cabeceras(origen: string | null): Headers {
      const cabeceras = new Headers({
        'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Vary': 'Origin',
        'Cache-Control': 'no-store',
      });
      if (origen !== null && permite(origen)) cabeceras.set('Access-Control-Allow-Origin', origen);
      return cabeceras;
    },
  };
}

// @ts-ignore Runtime Deno.
const entorno = (nombre: string) => Deno.env.get(nombre) || '';
const origenes = configurarOrigenesDrive(
  entorno('DRIVE_APP_ORIGIN'),
  entorno('DRIVE_APP_ADDITIONAL_ORIGIN'),
  entorno('DRIVE_DEV_ORIGIN'),
);
const urlSupabase = entorno('SUPABASE_URL');
const anon = entorno('SUPABASE_ANON_KEY');
const service = entorno('SUPABASE_SERVICE_ROLE_KEY');
const clienteId = entorno('DRIVE_OAUTH_CLIENT_ID');
const clienteSecreto = entorno('DRIVE_OAUTH_CLIENT_SECRET');
const bucketLegado = 'cumpleanios-disenos';
const maxBytes = 6 * 1024 * 1024;
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const origenesPersona = new Set(['ALUMNO', 'DOCENTE', 'ADMINISTRATIVO']);
const rolesLectura = new Set([
  'ADMINISTRADOR',
  'STAFF COMUNICACION',
  'COORDINADOR RECURSOS HUMANOS',
  'COORDINADOR CONTROL ESCOLAR',
  'COORDINADOR ACADEMICO',
]);
const rolesEdicionDiseno = new Set(['ADMINISTRADOR', 'STAFF COMUNICACION']);
const meses = ['01-Enero', '02-Febrero', '03-Marzo', '04-Abril', '05-Mayo', '06-Junio',
  '07-Julio', '08-Agosto', '09-Septiembre', '10-Octubre', '11-Noviembre', '12-Diciembre'];

const admin = createClient(urlSupabase, service, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const textoSeguro = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'diseno';

function permiteOrigenPorRol(rol: string, origen: string): boolean {
  if (rol === 'ADMINISTRADOR' || rol === 'STAFF COMUNICACION') return true;
  if (rol === 'COORDINADOR RECURSOS HUMANOS') return origen === 'ADMINISTRATIVO';
  if (rol === 'COORDINADOR CONTROL ESCOLAR') return origen === 'ALUMNO';
  if (rol === 'COORDINADOR ACADEMICO') return origen === 'DOCENTE' || origen === 'ALUMNO';
  return false;
}

function detectarMimeImagen(bytes: Uint8Array): { mime: 'image/png' | 'image/jpeg' | 'image/webp'; ext: string } | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

function decodificarBase64(b64: string): Uint8Array {
  const limpio = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  const binario = atob(limpio);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

function codificarBase64(bytes: Uint8Array): string {
  const bloque = 8192;
  const partes: string[] = [];
  for (let i = 0; i < bytes.length; i += bloque) {
    const sub = bytes.subarray(i, Math.min(i + bloque, bytes.length));
    let s = '';
    for (let j = 0; j < sub.length; j++) s += String.fromCharCode(sub[j]);
    partes.push(s);
  }
  return btoa(partes.join(''));
}

function driveConfigurado(): boolean {
  return Boolean(clienteId && clienteSecreto && entorno('DRIVE_TOKEN_KEY'));
}

async function claveCifrado(): Promise<CryptoKey> {
  const base64 = entorno('DRIVE_TOKEN_KEY');
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error('DRIVE_TOKEN_KEY inválida.');
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
}

async function descifrar(cifrado: string, iv: string): Promise<string> {
  const datos = Uint8Array.from(atob(cifrado), c => c.charCodeAt(0));
  const vector = Uint8Array.from(atob(iv), c => c.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: vector }, await claveCifrado(), datos));
}

let accesoCache: { tokenCifrado: string; token: string; vence: number } | null = null;

async function obtenerConexionDrive() {
  const { data, error } = await admin.from('comunicados_drive_conexion')
    .select('correo,token_cifrado,token_iv')
    .eq('id', true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('La cuenta institucional de Google Drive aún no está conectada. Administración puede conectarla en Configuración → Generales.');
  return data as { correo: string; token_cifrado: string; token_iv: string };
}

async function obtenerTokenDrive(): Promise<string> {
  const fila = await obtenerConexionDrive();
  if (accesoCache?.tokenCifrado === fila.token_cifrado && accesoCache.vence > Date.now() + 60_000) {
    return accesoCache.token;
  }
  const refresh = await descifrar(fila.token_cifrado, fila.token_iv);
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clienteId,
      client_secret: clienteSecreto,
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }),
  });
  if (!resp.ok) throw new Error('No se pudo renovar el acceso a Google Drive.');
  const json = await resp.json() as { access_token: string; expires_in?: number };
  accesoCache = {
    tokenCifrado: fila.token_cifrado,
    token: json.access_token,
    vence: Date.now() + Math.max(60, json.expires_in || 3600) * 1000,
  };
  return json.access_token;
}

async function driveJson(token: string, ruta: string, opciones: RequestInit = {}) {
  const resp = await fetch(`https://www.googleapis.com${ruta}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${token}`, ...opciones.headers },
  });
  if (!resp.ok) throw new Error(`Google Drive respondió con estado ${resp.status}.`);
  if (resp.status === 204) return null;
  return resp.json();
}

async function revocarPermisosPublicosArchivo(token: string, fileId: string) {
  try {
    const existentes = await driveJson(token,
      `/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,type,role)`);
    const publicos = (existentes?.permissions || []).filter((p: { type: string }) => p.type === 'anyone');
    for (const perm of publicos) {
      await driveJson(token,
        `/drive/v3/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(String(perm.id))}`, {
          method: 'DELETE',
        });
    }
  } catch (err) {
    if (!(err instanceof Error) || !err.message.includes('404')) {
      throw err;
    }
  }
}

async function enviarArchivoPapeleraDrive(token: string, fileId: string): Promise<boolean> {
  try {
    await revocarPermisosPublicosArchivo(token, fileId);
    const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    });
    if (resp.status === 404) return false;
    return resp.ok;
  } catch {
    return false;
  }
}

async function asegurarCarpeta(token: string, padre: string, nombre: string): Promise<string> {
  const escapado = nombre.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = `name = '${escapado}' and '${padre}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const encontrados = await driveJson(token, `/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=10`);
  if (encontrados.files?.length) return String(encontrados.files[0].id);
  const creado = await driveJson(token, '/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: nombre,
      mimeType: 'application/vnd.google-apps.folder',
      parents: padre === 'root' ? undefined : [padre],
    }),
  });
  return String(creado.id);
}

async function asegurarCarpetaRaizCumpleanios(token: string): Promise<string> {
  const { data: cfg } = await admin.from('cumpleanios_configuracion')
    .select('carpeta_raiz_drive_id')
    .eq('id', true)
    .maybeSingle();
  if (cfg?.carpeta_raiz_drive_id) {
    try {
      const check = await driveJson(token, `/drive/v3/files/${encodeURIComponent(cfg.carpeta_raiz_drive_id)}?fields=id,trashed`);
      if (check?.id && !check.trashed) return String(check.id);
    } catch {
      // Si se borró la carpeta raíz, se vuelve a crear de forma segura.
    }
  }
  const raizId = await asegurarCarpeta(token, 'root', 'Comunidad Universitaria - Cumpleaños');
  await admin.from('cumpleanios_configuracion')
    .update({ carpeta_raiz_drive_id: raizId, actualizado_en: new Date().toISOString() })
    .eq('id', true);
  return raizId;
}

async function subirArchivoDrive(
  token: string,
  carpetaId: string,
  nombreArchivo: string,
  mimeType: string,
  bytes: Uint8Array,
  appKey: string,
) {
  const limite = `cuom_cumple_${crypto.randomUUID().replace(/-/g, '')}`;
  const metadatos = JSON.stringify({
    name: nombreArchivo,
    parents: [carpetaId],
    mimeType,
    appProperties: { cumpleanios: appKey },
  });
  const cuerpo = new Blob([
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadatos}\r\n`,
    `--${limite}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    bytes,
    `\r\n--${limite}--`,
  ]);
  const creado = await driveJson(token, '/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    body: cuerpo,
  });
  return {
    id: String(creado.id),
    webViewLink: String(creado.webViewLink || `https://drive.google.com/file/d/${creado.id}/view`),
  };
}

async function usuarioAutorizado(req: Request) {
  const autorizacion = req.headers.get('Authorization') || '';
  const token = /^Bearer\s+(.+)$/i.exec(autorizacion)?.[1];
  if (!token) return null;
  const cliente = createClient(urlSupabase, anon, {
    global: { headers: { Authorization: autorizacion } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: identidad, error: errId } = await cliente.auth.getUser(token);
  if (errId || !identidad.user) return null;
  const { data: perfil, error: errPerf } = await admin.from('usuarios')
    .select('rol,activo')
    .eq('auth_id', identidad.user.id)
    .maybeSingle();
  if (errPerf || perfil?.activo !== true || !rolesLectura.has(String(perfil.rol))) return null;
  return { id: identidad.user.id, rol: String(perfil.rol) };
}

// @ts-ignore Runtime Deno.
Deno.serve(async (req: Request) => {
  const origenSolicitud = req.headers.get('Origin');
  const cabeceras = origenes.cabeceras(origenSolicitud);
  cabeceras.set('Content-Type', 'application/json; charset=utf-8');
  const json = (datos: unknown, status = 200) => new Response(JSON.stringify(datos), { status, headers: cabeceras });
  const fail = (mensaje: string, status = 400) => json({ error: mensaje }, status);

  if ((req.method === 'OPTIONS' || req.method === 'POST') && origenSolicitud !== null && !origenes.permite(origenSolicitud)) {
    return fail('Origen no autorizado.', 403);
  }
  if (req.method === 'OPTIONS') {
    cabeceras.delete('Content-Type');
    return new Response('ok', { headers: cabeceras });
  }
  if (req.method !== 'POST') return fail('Método no permitido.', 405);
  if (!urlSupabase || !anon || !service) return fail('Función sin configurar.', 503);

  try {
    const usuario = await usuarioAutorizado(req);
    if (!usuario) return fail('Sesión o rol no autorizado.', 403);

    const body = await req.json() as Record<string, unknown>;
    const action = String(body.action || '');

    // Acción global (sin persona_id ni año) para informar el estado de la cuenta institucional de Drive.
    if (action === 'estado_drive') {
      if (!rolesEdicionDiseno.has(usuario.rol)) {
        return fail('Sin permiso para consultar la conexión de Drive.', 403);
      }
      if (!driveConfigurado()) {
        return json({ conectado: false, correo: null });
      }
      const { data } = await admin.from('comunicados_drive_conexion')
        .select('correo')
        .eq('id', true)
        .maybeSingle();
      return json({
        conectado: Boolean(data?.correo),
        correo: data?.correo ? String(data.correo) : null,
      });
    }

    const personaOrigen = String(body.persona_origen || '').toUpperCase();
    const personaId = String(body.persona_id || '');
    const anio = Number(body.anio);

    if (!origenesPersona.has(personaOrigen) || !uuidRegex.test(personaId) || !Number.isInteger(anio) || anio < 2020 || anio > 2100) {
      return fail('Identificadores de persona o año inválidos.', 400);
    }

    if (action === 'obtener_imagen_firmada') {
      if (!permiteOrigenPorRol(usuario.rol, personaOrigen)) {
        return fail('No tienes permiso para ver diseños fuera de tu alcance.', 403);
      }
      const { data: diseno, error } = await admin.from('cumpleanios_disenos')
        .select('drive_file_id,storage_path,mime_type,nombre_archivo,drive_enlace_publico,drive_url_archivo')
        .eq('persona_origen', personaOrigen)
        .eq('persona_id', personaId)
        .eq('anio', anio)
        .maybeSingle();
      if (error || !diseno) {
        return fail('No hay diseño registrado para este año.', 404);
      }

      if (diseno.drive_file_id) {
        if (!driveConfigurado()) {
          return fail('Google Drive no está configurado en el servidor.', 503);
        }
        const tokenDrive = await obtenerTokenDrive();
        const descarga = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(diseno.drive_file_id)}?alt=media`,
          { headers: { Authorization: `Bearer ${tokenDrive}` } },
        );
        if (!descarga.ok) {
          return fail(`No se pudo descargar la imagen desde Google Drive (${descarga.status}).`, 502);
        }
        const bytes = new Uint8Array(await descarga.arrayBuffer());
        if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
          return fail('La imagen en Drive excede el tamaño permitido (6 MB).', 422);
        }
        const detectado = detectarMimeImagen(bytes);
        const mime = detectado?.mime || diseno.mime_type || 'image/png';
        return json({
          url: `data:${mime};base64,${codificarBase64(bytes)}`,
          mime_type: mime,
          nombre_archivo: diseno.nombre_archivo,
          drive_enlace_publico: diseno.drive_enlace_publico,
          drive_url_archivo: diseno.drive_url_archivo,
        });
      }

      if (diseno.storage_path) {
        const { data: firmado, error: errFirma } = await admin.storage
          .from(bucketLegado)
          .createSignedUrl(diseno.storage_path, 300);
        if (errFirma || !firmado?.signedUrl) {
          return fail('No se pudo generar la URL temporal del diseño.', 500);
        }
        return json({
          url: firmado.signedUrl,
          mime_type: diseno.mime_type,
          nombre_archivo: diseno.nombre_archivo,
          drive_enlace_publico: diseno.drive_enlace_publico,
          drive_url_archivo: diseno.drive_url_archivo,
        });
      }

      return fail('No hay archivo disponible para este diseño.', 404);
    }

    if (!rolesEdicionDiseno.has(usuario.rol)) {
      return fail('Solo Administración o Comunicación pueden modificar diseños.', 403);
    }

    if (action === 'marcar_check_entregado') {
      const entregado = Boolean(body.entregado_anual);
      const notas = typeof body.notas === 'string' ? body.notas.trim().slice(0, 500) : undefined;
      const payload: Record<string, unknown> = {
        persona_origen: personaOrigen,
        persona_id: personaId,
        anio,
        entregado_anual: entregado,
        actor_uid: usuario.id,
        actor_rol: usuario.rol,
        accion_auditoria: entregado ? 'MARCAR_DISENO_ENTREGADO' : 'DESMARCAR_DISENO_ENTREGADO',
      };
      if (notas !== undefined) payload.notas = notas;
      const { data, error } = await admin.rpc('cumpleanios_service_registrar_diseno_v1', { p_payload: payload });
      if (error) return fail(error.message, 400);
      return json({ ok: true, diseno: data });
    }

    if (action === 'subir_diseno') {
      if (!driveConfigurado()) {
        return fail('Google Drive debe estar configurado en Configuración → Generales para guardar diseños.', 503);
      }
      const base64 = typeof body.archivo_base64 === 'string' ? body.archivo_base64 : '';
      const nombreEntrada = typeof body.nombre_archivo === 'string' ? body.nombre_archivo : 'felicitacion.png';
      const mesNum = Math.min(Math.max(Number(body.mes) || new Date().getMonth() + 1, 1), 12);
      const marcarEntregado = body.entregado_anual === undefined ? true : Boolean(body.entregado_anual);
      const notas = typeof body.notas === 'string' ? body.notas.trim().slice(0, 500) : null;

      if (!base64) return fail('Falta el archivo de imagen.', 400);
      const bytes = decodificarBase64(base64);
      if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
        return fail('La imagen debe pesar entre 1 byte y 6 MB.', 400);
      }
      const detectado = detectarMimeImagen(bytes);
      if (!detectado) {
        return fail('Solo se permiten imágenes reales en formato PNG, JPEG o WebP.', 400);
      }

      const { data: previo } = await admin.from('cumpleanios_disenos')
        .select('drive_file_id,origen_diseno,storage_path')
        .eq('persona_origen', personaOrigen)
        .eq('persona_id', personaId)
        .eq('anio', anio)
        .maybeSingle();

      const tokenDrive = await obtenerTokenDrive();
      const raizId = await asegurarCarpetaRaizCumpleanios(tokenDrive);
      const carpetaAnio = await asegurarCarpeta(tokenDrive, raizId, String(anio));
      const driveCarpetaId = await asegurarCarpeta(tokenDrive, carpetaAnio, meses[mesNum - 1]);
      const nombreLimpio = `${textoSeguro(nombreEntrada.replace(/\.[^.]+$/, ''))}_${personaId.slice(0, 8)}.${detectado.ext}`;
      const subido = await subirArchivoDrive(
        tokenDrive,
        driveCarpetaId,
        nombreLimpio,
        detectado.mime,
        bytes,
        `${anio}:${personaOrigen}:${personaId}`,
      );

      const { data, error } = await admin.rpc('cumpleanios_service_registrar_diseno_v1', {
        p_payload: {
          persona_origen: personaOrigen,
          persona_id: personaId,
          anio,
          drive_file_id: subido.id,
          drive_carpeta_id: driveCarpetaId,
          drive_url_archivo: subido.webViewLink,
          drive_enlace_publico: null,
          drive_permiso_publico_id: null,
          enlace_publico_activo: false,
          storage_path: null,
          telegram_file_id: null,
          mime_type: detectado.mime,
          tamano_bytes: bytes.byteLength,
          nombre_archivo: nombreEntrada.slice(0, 140),
          origen_diseno: 'SUBIDA_DIRECTA',
          entregado_anual: marcarEntregado,
          notas,
          actor_uid: usuario.id,
          actor_rol: usuario.rol,
          accion_auditoria: previo ? 'REEMPLAZAR_DISENO' : 'SUBIR_DISENO',
        },
      });
      if (error) return fail(error.message, 400);

      // Reemplazo limpio: evita dejar archivos huérfanos en Google Drive o Storage legado.
      if (previo?.drive_file_id && previo.drive_file_id !== subido.id && previo.origen_diseno === 'SUBIDA_DIRECTA') {
        await enviarArchivoPapeleraDrive(tokenDrive, previo.drive_file_id);
      }
      if (previo?.storage_path) {
        await admin.storage.from(bucketLegado).remove([previo.storage_path]).catch(() => undefined);
      }

      return json({ ok: true, diseno: data });
    }

    if (action === 'eliminar_diseno') {
      const { data: actual, error: errBusca } = await admin.from('cumpleanios_disenos')
        .select('id,drive_file_id,origen_diseno,drive_permiso_publico_id,storage_path')
        .eq('persona_origen', personaOrigen)
        .eq('persona_id', personaId)
        .eq('anio', anio)
        .maybeSingle();
      if (errBusca) return fail(errBusca.message, 500);
      if (!actual) return fail('No existe un diseño registrado para eliminar.', 404);

      let enviadoPapelera = false;
      if (actual.drive_file_id && driveConfigurado()) {
        const tokenDrive = await obtenerTokenDrive();
        if (actual.origen_diseno === 'SUBIDA_DIRECTA') {
          enviadoPapelera = await enviarArchivoPapeleraDrive(tokenDrive, actual.drive_file_id);
        } else if (actual.drive_permiso_publico_id) {
          // Registros legados vinculados con DrivePicker: solo revocar permiso público, sin borrar el original.
          await revocarPermisosPublicosArchivo(tokenDrive, actual.drive_file_id).catch(() => undefined);
        }
      }

      if (actual.storage_path) {
        await admin.storage.from(bucketLegado).remove([actual.storage_path]).catch(() => undefined);
      }

      const { error: errDel } = await admin.from('cumpleanios_disenos')
        .delete()
        .eq('id', actual.id);
      if (errDel) return fail(errDel.message, 500);

      await admin.from('cumpleanios_auditoria').insert({
        accion: 'ELIMINAR_DISENO',
        entidad: 'cumpleanios_disenos',
        entidad_id: String(actual.id),
        actor_uid: usuario.id,
        actor_rol: usuario.rol,
        detalle: {
          persona_origen: personaOrigen,
          persona_id: personaId,
          anio,
          origen_diseno: actual.origen_diseno,
          enviado_a_papelera_drive: enviadoPapelera,
        },
      });

      return json({ ok: true, enviado_a_papelera_drive: enviadoPapelera });
    }

    if (action === 'habilitar_enlace' || action === 'revocar_enlace') {
      const { data: diseno, error } = await admin.from('cumpleanios_disenos')
        .select('drive_file_id,drive_permiso_publico_id,drive_url_archivo')
        .eq('persona_origen', personaOrigen)
        .eq('persona_id', personaId)
        .eq('anio', anio)
        .maybeSingle();
      if (error || !diseno?.drive_file_id) {
        return fail('Primero sube un archivo en Google Drive para este diseño.', 400);
      }
      const tokenDrive = await obtenerTokenDrive();

      if (action === 'habilitar_enlace') {
        const existentes = await driveJson(tokenDrive,
          `/drive/v3/files/${encodeURIComponent(diseno.drive_file_id)}/permissions?fields=permissions(id,type,role)`);
        let permId = existentes.permissions?.find((p: { type: string; role: string }) =>
          p.type === 'anyone' && p.role === 'reader')?.id as string | undefined;
        if (!permId) {
          const creado = await driveJson(tokenDrive,
            `/drive/v3/files/${encodeURIComponent(diseno.drive_file_id)}/permissions?fields=id`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type: 'anyone', role: 'reader', allowFileDiscovery: false }),
            });
          permId = String(creado.id);
        }
        const enlacePublico = diseno.drive_url_archivo || `https://drive.google.com/file/d/${diseno.drive_file_id}/view`;
        const { data: act, error: errAct } = await admin.rpc('cumpleanios_service_registrar_diseno_v1', {
          p_payload: {
            persona_origen: personaOrigen,
            persona_id: personaId,
            anio,
            drive_enlace_publico: enlacePublico,
            drive_permiso_publico_id: permId,
            enlace_publico_activo: true,
            actor_uid: usuario.id,
            actor_rol: usuario.rol,
            accion_auditoria: 'HABILITAR_ENLACE_PUBLICO',
          },
        });
        if (errAct) return fail(errAct.message, 400);
        return json({ ok: true, diseno: act });
      }

      await revocarPermisosPublicosArchivo(tokenDrive, diseno.drive_file_id);
      const { data: act, error: errAct } = await admin.rpc('cumpleanios_service_registrar_diseno_v1', {
        p_payload: {
          persona_origen: personaOrigen,
          persona_id: personaId,
          anio,
          drive_enlace_publico: null,
          drive_permiso_publico_id: null,
          enlace_publico_activo: false,
          actor_uid: usuario.id,
          actor_rol: usuario.rol,
          accion_auditoria: 'REVOCAR_ENLACE_PUBLICO',
        },
      });
      if (errAct) return fail(errAct.message, 400);
      return json({ ok: true, diseno: act });
    }

    return fail('Acción no reconocida.', 400);
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : 'Error interno en cumpleanios-drive.';
    return fail(mensaje, 500);
  }
});
