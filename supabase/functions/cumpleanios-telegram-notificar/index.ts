// Edge Function: cumpleanios-telegram-notificar
// Autocontenida (sin imports relativos locales) para despliegue por CLI o Dashboard.
// Envía alertas programadas (DIARIO, SEMANAL, PENDIENTES_DISENO) o PRUEBA manual.
// En alertas DIARIO con confirmación activa envía diseños por sendPhoto usando
// caché telegram_file_id (Opción C) y descarga directa de Google Drive (Opción A).
// Autenticación: cabecera X-Cron-Secret (igual a CUMPLEANIOS_CRON_SECRET) o JWT de ADMINISTRADOR activo.
//
// @ts-ignore Deno resuelve el módulo al desplegar.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

// @ts-ignore Runtime Deno.
const entorno = (nombre: string) => Deno.env.get(nombre) || '';
const urlSupabase = entorno('SUPABASE_URL');
const anon = entorno('SUPABASE_ANON_KEY');
const service = entorno('SUPABASE_SERVICE_ROLE_KEY');
const cronSecret = entorno('CUMPLEANIOS_CRON_SECRET');
const telegramToken = entorno('TELEGRAM_BOT_TOKEN');
const clienteIdDrive = entorno('DRIVE_OAUTH_CLIENT_ID');
const clienteSecretoDrive = entorno('DRIVE_OAUTH_CLIENT_SECRET');
const driveTokenKey = entorno('DRIVE_TOKEN_KEY');

const MAX_TARJETAS_POR_ENVIO = 15;
const MAX_IMAGEN_BYTES = 6 * 1024 * 1024;
const URL_MODULO_WEB = 'https://gestion.cuom.edu.mx/#/cumpleanios';
const MESES_CORTOS = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
] as const;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const admin = createClient(urlSupabase, service, {
  auth: { autoRefreshToken: false, persistSession: false },
});

interface TelegramApiResponse {
  ok: boolean;
  result?: {
    message_id?: number;
    photo?: Array<{ file_id: string }>;
  };
  description?: string;
}

interface PlantillaServicio {
  perfil: string;
  cuerpo_whatsapp: string;
  predeterminada: boolean;
  activa: boolean;
}

interface RegistroServicio {
  persona_origen: string;
  persona_id: string;
  anio: number;
  nombre_completo: string;
  subtitulo: string;
  clave: string;
  fecha_celebracion: string | null;
  dias_restantes: number | null;
  entregado_anual: boolean;
  drive_file_id: string | null;
  telegram_file_id: string | null;
  mime_type: string | null;
  nombre_archivo: string | null;
  drive_enlace_publico: string | null;
  enlace_publico_activo: boolean;
  envio_estado: string | null;
  whatsapp_telefono: string | null;
}

function compararSeguro(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatearFechaCortaEs(iso: string | null | undefined): string {
  if (!iso) return 'Sin fecha';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  const dia = Number(m[3]);
  const mesIdx = Number(m[2]) - 1;
  if (mesIdx < 0 || mesIdx > 11) return iso;
  return `${dia} ${MESES_CORTOS[mesIdx]}`;
}

async function obtenerPlantillasActivas(): Promise<PlantillaServicio[]> {
  const { data, error } = await admin.from('cumpleanios_plantillas')
    .select('perfil,cuerpo_whatsapp,predeterminada,activa')
    .eq('activa', true);
  if (error || !data) return [];
  return data as PlantillaServicio[];
}

function construirMensajeWhatsApp(r: RegistroServicio, plantillas: PlantillaServicio[]): string {
  const plantilla = plantillas.find(p => p.perfil === r.persona_origen && p.predeterminada && p.activa)
    || plantillas.find(p => p.perfil === r.persona_origen && p.activa);
  const base = plantilla?.cuerpo_whatsapp
    || `¡Feliz cumpleaños, ${r.nombre_completo}! Te deseamos un excelente día de parte del Centro Universitario Oriente de México.`;
  return base
    .replace(/\{nombre\}/g, r.nombre_completo || '')
    .replace(/\{subtitulo\}/g, r.subtitulo || '')
    .replace(/\{clave\}/g, r.clave || '')
    .replace(/\{fecha\}/g, formatearFechaCortaEs(r.fecha_celebracion))
    .trim();
}

function construirEnlaceWhatsAppTarjeta(r: RegistroServicio, plantillas: PlantillaServicio[]): string | null {
  const digitos = (r.whatsapp_telefono || '').replace(/\D/g, '');
  if (digitos.length !== 10) return null;
  const base = `https://wa.me/52${digitos}`;
  const original = construirMensajeWhatsApp(r, plantillas);
  if (!original) return base;
  let url = `${base}?text=${encodeURIComponent(original)}`;
  if (url.length <= 1900) return url;
  const caracteres = Array.from(original);
  for (let max = 650; max >= 50; max -= 50) {
    const recortado = caracteres.slice(0, max).join('').trimEnd();
    url = `${base}?text=${encodeURIComponent(recortado)}`;
    if (url.length <= 1900) return url;
  }
  return base;
}

function fechaHoyCdmx(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function partirBloques(lineas: string[], maxLen = 3700): string[] {
  const bloques: string[] = [];
  let actual = '';
  for (const linea of lineas) {
    if ((actual + '\n' + linea).length > maxLen && actual.length > 0) {
      bloques.push(actual);
      actual = linea;
    } else {
      actual = actual ? `${actual}\n${linea}` : linea;
    }
  }
  if (actual) bloques.push(actual);
  return bloques;
}

function driveDisponible(): boolean {
  return Boolean(clienteIdDrive && clienteSecretoDrive && driveTokenKey);
}

let driveTokenCache: { tokenCifrado: string; token: string; vence: number } | null = null;

async function descifrarTokenDrive(cifrado: string, iv: string): Promise<string> {
  const claveBytes = Uint8Array.from(atob(driveTokenKey), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', claveBytes, 'AES-GCM', false, ['decrypt']);
  const datos = Uint8Array.from(atob(cifrado), c => c.charCodeAt(0));
  const vector = Uint8Array.from(atob(iv), c => c.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: vector }, key, datos));
}

async function obtenerTokenDrive(): Promise<string | null> {
  if (!driveDisponible()) return null;
  const { data, error } = await admin.from('comunicados_drive_conexion')
    .select('token_cifrado,token_iv')
    .eq('id', true)
    .maybeSingle();
  if (error || !data) return null;
  if (driveTokenCache?.tokenCifrado === data.token_cifrado && driveTokenCache.vence > Date.now() + 60_000) {
    return driveTokenCache.token;
  }
  const refresh = await descifrarTokenDrive(data.token_cifrado, data.token_iv);
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clienteIdDrive,
      client_secret: clienteSecretoDrive,
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }),
  });
  if (!resp.ok) return null;
  const json = await resp.json() as { access_token: string; expires_in?: number };
  driveTokenCache = {
    tokenCifrado: data.token_cifrado,
    token: json.access_token,
    vence: Date.now() + Math.max(60, json.expires_in || 3600) * 1000,
  };
  return json.access_token;
}

async function descargarImagenDrive(fileId: string, mimeFallback: string | null): Promise<{ bytes: Uint8Array; mime: string } | null> {
  try {
    const token = await obtenerTokenDrive();
    if (!token) return null;
    const resp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!resp.ok) return null;
    const bytes = new Uint8Array(await resp.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGEN_BYTES) return null;
    const contentType = resp.headers.get('content-type')?.split(';')[0] || mimeFallback || 'image/png';
    return { bytes, mime: contentType };
  } catch {
    return null;
  }
}

async function enviarTelegram(chatId: string, html: string, replyMarkup?: unknown): Promise<number | null> {
  const resp = await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    }),
  });
  const data = await resp.json() as TelegramApiResponse;
  if (!resp.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${resp.status}`);
  }
  return data.result?.message_id ?? null;
}

async function sendPhotoCacheada(
  chatId: string,
  r: RegistroServicio,
  caption: string,
  replyMarkup?: unknown,
): Promise<number | null> {
  if (r.telegram_file_id) {
    const resp = await fetch(`https://api.telegram.org/bot${telegramToken}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        photo: r.telegram_file_id,
        caption,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    const data = await resp.json().catch(() => null) as TelegramApiResponse | null;
    if (resp.ok && data?.ok) return data.result?.message_id ?? null;
  }

  if (r.drive_file_id) {
    const img = await descargarImagenDrive(r.drive_file_id, r.mime_type);
    if (img) {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('photo', new Blob([img.bytes], { type: img.mime }), r.nombre_archivo || 'felicitacion.png');
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      if (replyMarkup) form.append('reply_markup', JSON.stringify(replyMarkup));

      const resp = await fetch(`https://api.telegram.org/bot${telegramToken}/sendPhoto`, {
        method: 'POST',
        body: form,
      });
      const data = await resp.json().catch(() => null) as TelegramApiResponse | null;
      if (resp.ok && data?.ok) {
        const nuevoFileId = data.result?.photo?.at(-1)?.file_id;
        if (nuevoFileId) {
          await admin.rpc('cumpleanios_service_guardar_telegram_file_id_v1', {
            p_origen: r.persona_origen,
            p_persona_id: r.persona_id,
            p_anio: r.anio,
            p_file_id: nuevoFileId,
          });
        }
        return data.result?.message_id ?? null;
      }
    }
  }

  return enviarTelegram(chatId, caption, replyMarkup);
}

async function esAdminJwt(req: Request): Promise<boolean> {
  const autorizacion = req.headers.get('Authorization') || '';
  const token = /^Bearer\s+(.+)$/i.exec(autorizacion)?.[1];
  if (!token) return false;
  const cliente = createClient(urlSupabase, anon, {
    global: { headers: { Authorization: autorizacion } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: identidad } = await cliente.auth.getUser(token);
  if (!identidad.user) return false;
  const { data: perfil } = await admin.from('usuarios')
    .select('rol,activo')
    .eq('auth_id', identidad.user.id)
    .maybeSingle();
  return perfil?.activo === true && perfil?.rol === 'ADMINISTRADOR';
}

// @ts-ignore Runtime Deno.
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const json = (datos: unknown, status = 200) => new Response(JSON.stringify(datos), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  if (!telegramToken) return json({ error: 'TELEGRAM_BOT_TOKEN no está configurado.' }, 503);

  try {
    const recibidoCron = req.headers.get('X-Cron-Secret') || '';
    const autorizadoCron = cronSecret.length >= 16 && compararSeguro(recibidoCron, cronSecret);
    const autorizadoAdmin = !autorizadoCron && await esAdminJwt(req);
    if (!autorizadoCron && !autorizadoAdmin) {
      return json({ error: 'No autorizado.' }, 403);
    }

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const tipo = String(body.tipo || 'DIARIO').toUpperCase();
    const destinoIdFiltro = typeof body.destino_id === 'string' ? body.destino_id : null;
    const forzar = Boolean(body.forzar) && autorizadoAdmin;

    if (!['DIARIO', 'SEMANAL', 'PENDIENTES_DISENO', 'PRUEBA'].includes(tipo)) {
      return json({ error: 'Tipo de alerta inválido.' }, 400);
    }

    const { data: cfg } = await admin.from('cumpleanios_configuracion')
      .select('activo_alertas_telegram')
      .eq('id', true)
      .maybeSingle();

    if (tipo !== 'PRUEBA' && !forzar && !cfg?.activo_alertas_telegram) {
      return json({ ok: true, omitido: 'Alertas de Telegram desactivadas en configuración.' });
    }

    let queryDest = admin.from('cumpleanios_telegram_destinos')
      .select('id,nombre,chat_id,alcance,activo,permite_confirmar_envio,recibe_diario,recibe_semanal,recibe_pendientes_diseno')
      .eq('activo', true);

    if (destinoIdFiltro) queryDest = queryDest.eq('id', destinoIdFiltro);
    if (tipo === 'DIARIO') queryDest = queryDest.eq('recibe_diario', true);
    if (tipo === 'SEMANAL') queryDest = queryDest.eq('recibe_semanal', true);
    if (tipo === 'PENDIENTES_DISENO') queryDest = queryDest.eq('recibe_pendientes_diseno', true);

    const { data: destinos, error: errDest } = await queryDest;
    if (errDest) throw new Error(errDest.message);
    if (!destinos?.length) return json({ ok: true, enviados: 0, detalle: 'Sin destinos activos para este aviso.' });

    const fechaLocal = fechaHoyCdmx();
    const resultados: Array<{ destino: string; estado: string; mensajes: number; error?: string }> = [];
    let plantillasCache: PlantillaServicio[] | null = null;

    for (const dest of destinos) {
      if (tipo !== 'PRUEBA' && !forzar) {
        const { data: yaEnviado } = await admin.from('cumpleanios_telegram_bitacora')
          .select('id')
          .eq('destino_id', dest.id)
          .eq('tipo_aviso', tipo)
          .eq('fecha_local', fechaLocal)
          .maybeSingle();
        if (yaEnviado) {
          resultados.push({ destino: dest.nombre, estado: 'YA_ENVIADO', mensajes: 0 });
          continue;
        }
      }

      try {
        const esCom = dest.alcance === 'COMUNICACION';
        const messageIds: number[] = [];

        if (tipo === 'PRUEBA') {
          const msgId = await enviarTelegram(
            dest.chat_id,
            `✅ <b>Prueba de conexión CUOM Gestión</b>\nDestino: ${escaparHtml(dest.nombre)}\nAlcance: <code>${escaparHtml(dest.alcance)}</code>\nFecha local: ${fechaLocal}`,
          );
          if (msgId) messageIds.push(msgId);
          resultados.push({ destino: dest.nombre, estado: 'ENVIADO', mensajes: messageIds.length });
          continue;
        }

        const tipoConsulta = tipo === 'DIARIO' ? 'HOY' : tipo === 'SEMANAL' ? 'SEMANA' : 'PENDIENTES';
        const { data: res, error: errRpc } = await admin.rpc('cumpleanios_service_consultar_alcance_v1', {
          p_alcance: dest.alcance,
          p_filtros: { tipo: tipoConsulta },
        });
        if (errRpc) throw new Error(errRpc.message);
        const filas = (res?.registros || []) as RegistroServicio[];

        if (!filas.length) {
          await admin.from('cumpleanios_telegram_bitacora').upsert({
            destino_id: dest.id,
            tipo_aviso: tipo,
            fecha_local: fechaLocal,
            telegram_message_ids: [],
            registros_enviados: 0,
            estado: 'SIN_NOVEDADES',
          }, { onConflict: 'destino_id,tipo_aviso,fecha_local' });
          resultados.push({ destino: dest.nombre, estado: 'SIN_NOVEDADES', mensajes: 0 });
          continue;
        }

        if (tipo === 'DIARIO' && !esCom && dest.permite_confirmar_envio) {
          if (plantillasCache === null) {
            plantillasCache = await obtenerPlantillasActivas();
          }
          const visibles = filas.slice(0, MAX_TARJETAS_POR_ENVIO);
          const restantes = filas.length - visibles.length;

          for (const r of visibles) {
            const tieneDiseno = Boolean(r.drive_file_id || r.telegram_file_id);
            const disenoTexto = r.entregado_anual || r.drive_file_id ? '🎨 Diseño listo' : '⚠️ Falta diseño';
            const enlaceDrive = r.enlace_publico_activo && r.drive_enlace_publico
              ? `\n🔗 <a href="${escaparHtml(r.drive_enlace_publico)}">Ver en Drive</a>`
              : '';
            const enviadoBadge = r.envio_estado === 'ENVIADO' ? '\n✅ <i>Ya marcado como enviado</i>' : '';
            const tipImagen = r.envio_estado !== 'ENVIADO' && tieneDiseno
              ? '\n<i>Tip: copia la imagen de arriba y pégala en WhatsApp.</i>'
              : '';
            const caption = [
              `🎂 <b>Cumpleaños de hoy</b>`,
              `<b>${escaparHtml(r.nombre_completo)}</b>`,
              `${escaparHtml(r.persona_origen)} · ${escaparHtml(r.subtitulo)}`,
              disenoTexto + enlaceDrive + enviadoBadge + tipImagen,
            ].join('\n').slice(0, 1020);

            let markup: { inline_keyboard: Array<Array<Record<string, string>>> } | undefined;
            if (r.envio_estado !== 'ENVIADO') {
              const enlaceWa = construirEnlaceWhatsAppTarjeta(r, plantillasCache);
              const filaPrincipal: Array<Record<string, string>> = enlaceWa
                ? [
                    { text: '📱 Abrir WhatsApp', url: enlaceWa },
                    {
                      text: '✅ Marcar enviado',
                      callback_data: `env:${r.persona_origen}:${r.persona_id}:${r.anio}`,
                    },
                  ]
                : [
                    {
                      text: '✅ Marcar enviado',
                      callback_data: `env:${r.persona_origen}:${r.persona_id}:${r.anio}`,
                    },
                  ];
              markup = {
                inline_keyboard: [
                  filaPrincipal,
                  [{ text: '🌐 Copiar y enviar en Gestión Web', url: URL_MODULO_WEB }],
                ],
              };
            }
            const msgId = await sendPhotoCacheada(dest.chat_id, r, caption, markup);
            if (msgId) {
              messageIds.push(msgId);
              await admin.from('cumpleanios_envios').upsert({
                persona_origen: r.persona_origen,
                persona_id: r.persona_id,
                anio: r.anio,
                telegram_chat_id: dest.chat_id,
                telegram_message_id: msgId,
                actualizado_en: new Date().toISOString(),
              }, { onConflict: 'persona_origen,persona_id,anio' });
            }
          }

          if (restantes > 0) {
            const msgIdAviso = await enviarTelegram(
              dest.chat_id,
              `ℹ️ Se mostraron las primeras ${visibles.length} tarjetas. Faltan <b>${restantes}</b> más para hoy; revísalos en <a href="${URL_MODULO_WEB}">CUOM Gestión Web</a>.`,
            );
            if (msgIdAviso) messageIds.push(msgIdAviso);
          }
        } else {
          const encabezado = tipo === 'DIARIO'
            ? `🎂 <b>Cumpleaños de hoy (${fechaLocal})</b>`
            : tipo === 'SEMANAL'
              ? `📅 <b>Próximos cumpleaños de la semana</b>`
              : `🎨 <b>Diseños pendientes de cumpleaños</b>`;
          const lineas = [encabezado, ''];
          for (const r of filas) {
            const fecha = r.fecha_celebracion || '';
            const estadoDiseno = r.entregado_anual || r.drive_file_id ? '🎨 Listo' : '⏳ Sin diseño';
            const estadoEnvio = esCom ? '' : (r.envio_estado === 'ENVIADO' ? ' · ✅ Enviado' : ' · Pendiente');
            lineas.push(`• <b>${escaparHtml(r.nombre_completo)}</b> (${escaparHtml(r.persona_origen)}, ${fecha}) — ${estadoDiseno}${estadoEnvio}`);
          }
          const bloques = partirBloques(lineas);
          for (const bloque of bloques) {
            const msgId = await enviarTelegram(dest.chat_id, bloque);
            if (msgId) messageIds.push(msgId);
          }
        }

        await admin.from('cumpleanios_telegram_bitacora').upsert({
          destino_id: dest.id,
          tipo_aviso: tipo,
          fecha_local: fechaLocal,
          telegram_message_ids: messageIds,
          registros_enviados: filas.length,
          estado: 'ENVIADO',
        }, { onConflict: 'destino_id,tipo_aviso,fecha_local' });

        resultados.push({ destino: dest.nombre, estado: 'ENVIADO', mensajes: messageIds.length });
      } catch (err) {
        const msgErr = err instanceof Error ? err.message : 'Error al enviar';
        await admin.from('cumpleanios_telegram_bitacora').upsert({
          destino_id: dest.id,
          tipo_aviso: tipo,
          fecha_local: fechaLocal,
          estado: 'ERROR',
          error: msgErr.slice(0, 500),
        }, { onConflict: 'destino_id,tipo_aviso,fecha_local' });
        resultados.push({ destino: dest.nombre, estado: 'ERROR', mensajes: 0, error: msgErr });
      }
    }

    return json({ ok: true, fecha_local: fechaLocal, tipo, resultados });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Error interno.' }, 500);
  }
});
