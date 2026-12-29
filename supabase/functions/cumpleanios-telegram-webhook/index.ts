// Edge Function: cumpleanios-telegram-webhook
// Autocontenida (sin imports relativos locales) para despliegue por CLI o Dashboard.
// 1. Recibe actualizaciones de Telegram (valida X-Telegram-Bot-Api-Secret-Token).
//    Soporta /hoy, /semana, /pendientes, /sin_diseno y callback_query "✅ Marcar enviado".
// 2. Envía diseños directo por sendPhoto usando caché telegram_file_id (Opción C)
//    y descarga desde Google Drive (Opción A, 0 MB en Supabase Storage).
// 3. Soporta sincronización inversa desde la web (JWT autenticado) actualizando
//    mensajes de texto o caption de fotos.
//
// @ts-ignore Deno resuelve el módulo al desplegar.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

// @ts-ignore Runtime Deno.
const entorno = (nombre: string) => Deno.env.get(nombre) || '';
const urlSupabase = entorno('SUPABASE_URL');
const anon = entorno('SUPABASE_ANON_KEY');
const service = entorno('SUPABASE_SERVICE_ROLE_KEY');
const telegramToken = entorno('TELEGRAM_BOT_TOKEN');
const webhookSecret = entorno('TELEGRAM_WEBHOOK_SECRET');
const clienteIdDrive = entorno('DRIVE_OAUTH_CLIENT_ID');
const clienteSecretoDrive = entorno('DRIVE_OAUTH_CLIENT_SECRET');
const driveTokenKey = entorno('DRIVE_TOKEN_KEY');

const MAX_TARJETAS_POR_COMANDO = 15;
const MAX_IMAGEN_BYTES = 6 * 1024 * 1024;
const URL_MODULO_WEB = 'https://gestion.cuom.edu.mx/#/cumpleanios';
const MESES_CORTOS = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
] as const;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-bot-api-secret-token',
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

async function telegramApi(metodo: string, payload: Record<string, unknown>): Promise<TelegramApiResponse | null> {
  if (!telegramToken) return null;
  const resp = await fetch(`https://api.telegram.org/bot${telegramToken}/${metodo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  try {
    return await resp.json() as TelegramApiResponse;
  } catch {
    return { ok: resp.ok };
  }
}

async function telegramSendPhotoBytes(
  chatId: string,
  bytes: Uint8Array,
  mime: string,
  nombreArchivo: string,
  caption: string,
  replyMarkup?: unknown,
): Promise<TelegramApiResponse | null> {
  if (!telegramToken) return null;
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('photo', new Blob([bytes], { type: mime }), nombreArchivo || 'felicitacion.png');
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  if (replyMarkup) form.append('reply_markup', JSON.stringify(replyMarkup));

  const resp = await fetch(`https://api.telegram.org/bot${telegramToken}/sendPhoto`, {
    method: 'POST',
    body: form,
  });
  try {
    return await resp.json() as TelegramApiResponse;
  } catch {
    return { ok: resp.ok };
  }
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

async function enviarListaDisenosPendientes(chatId: string, alcance: string) {
  const { data: res, error } = await admin.rpc('cumpleanios_service_consultar_alcance_v1', {
    p_alcance: alcance,
    p_filtros: { tipo: 'PENDIENTES' },
  });
  if (error) {
    await telegramApi('sendMessage', { chat_id: chatId, text: 'No se pudo consultar en este momento.' });
    return;
  }
  const filas = (res?.registros || []) as RegistroServicio[];
  if (!filas.length) {
    await telegramApi('sendMessage', {
      chat_id: chatId,
      text: '🎨 <b>Diseños pendientes</b>\n✅ Sin diseños pendientes para este periodo.',
      parse_mode: 'HTML',
    });
    return;
  }
  const lineas = ['🎨 <b>Diseños pendientes</b>', ''];
  for (const r of filas) {
    const diseno = r.entregado_anual ? '🎨 Listo' : '⏳ Sin diseño';
    lineas.push(`• <b>${escaparHtml(r.nombre_completo)}</b> (${escaparHtml(r.persona_origen)}, ${r.fecha_celebracion || ''}) — ${diseno}`);
  }
  for (const bloque of partirBloques(lineas)) {
    await telegramApi('sendMessage', {
      chat_id: chatId,
      text: bloque,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
  }
}

async function enviarTarjeta(
  chatId: string,
  r: RegistroServicio,
  opciones: { esCom: boolean; permiteConfirmar: boolean; plantillas: PlantillaServicio[] },
) {
  const { esCom, permiteConfirmar, plantillas } = opciones;
  const tieneDiseno = Boolean(r.drive_file_id || r.telegram_file_id);
  const disenoTexto = r.entregado_anual || r.drive_file_id ? '🎨 Diseño listo' : '⚠️ Falta diseño';
  const enlaceDrive = r.enlace_publico_activo && r.drive_enlace_publico
    ? `\n🔗 <a href="${escaparHtml(r.drive_enlace_publico)}">Ver en Drive</a>`
    : '';
  const enviadoBadge = !esCom && r.envio_estado === 'ENVIADO'
    ? '\n✅ <i>Ya marcado como enviado</i>'
    : '';
  const tipImagen = !esCom && permiteConfirmar && r.envio_estado !== 'ENVIADO' && tieneDiseno
    ? '\n<i>Tip: copia la imagen de arriba y pégala en WhatsApp.</i>'
    : '';
  const caption = [
    `🎂 <b>Cumpleaños de hoy</b>`,
    `<b>${escaparHtml(r.nombre_completo)}</b>`,
    `${escaparHtml(r.persona_origen)} · ${escaparHtml(r.subtitulo)}`,
    disenoTexto + enlaceDrive + enviadoBadge + tipImagen,
  ].join('\n').slice(0, 1020);

  let replyMarkup: { inline_keyboard: Array<Array<Record<string, string>>> } | undefined;
  if (!esCom && permiteConfirmar && r.envio_estado !== 'ENVIADO') {
    const enlaceWa = construirEnlaceWhatsAppTarjeta(r, plantillas);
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
    replyMarkup = {
      inline_keyboard: [
        filaPrincipal,
        [{ text: '🌐 Copiar y enviar en Gestión Web', url: URL_MODULO_WEB }],
      ],
    };
  }

  let resp: TelegramApiResponse | null = null;

  // 1. Reutilizar file_id de Telegram (0 bytes de Drive y 0 bytes de Storage).
  if (r.telegram_file_id) {
    resp = await telegramApi('sendPhoto', {
      chat_id: chatId,
      photo: r.telegram_file_id,
      caption,
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    if (!resp?.ok) {
      resp = null; // file_id obsoleto: intentar descarga fresca desde Drive.
    }
  }

  // 2. Descargar desde Google Drive y cachear el nuevo file_id en BD.
  if (!resp && r.drive_file_id) {
    const img = await descargarImagenDrive(r.drive_file_id, r.mime_type);
    if (img) {
      resp = await telegramSendPhotoBytes(
        chatId,
        img.bytes,
        img.mime,
        r.nombre_archivo || 'felicitacion.png',
        caption,
        replyMarkup,
      );
      const nuevoFileId = resp?.ok ? resp.result?.photo?.at(-1)?.file_id : undefined;
      if (nuevoFileId) {
        await admin.rpc('cumpleanios_service_guardar_telegram_file_id_v1', {
          p_origen: r.persona_origen,
          p_persona_id: r.persona_id,
          p_anio: r.anio,
          p_file_id: nuevoFileId,
        });
      }
    }
  }

  // 3. Respaldo a mensaje de texto si no hay diseño o falló Drive/sendPhoto.
  if (!resp?.ok) {
    resp = await telegramApi('sendMessage', {
      chat_id: chatId,
      text: caption,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  const messageId = resp?.ok ? resp.result?.message_id : undefined;
  if (!esCom && permiteConfirmar && messageId) {
    await admin.from('cumpleanios_envios').upsert({
      persona_origen: r.persona_origen,
      persona_id: r.persona_id,
      anio: r.anio,
      telegram_chat_id: chatId,
      telegram_message_id: messageId,
      actualizado_en: new Date().toISOString(),
    }, { onConflict: 'persona_origen,persona_id,anio' });
  }
}

async function enviarTarjetasConTope(
  chatId: string,
  filas: RegistroServicio[],
  opciones: { esCom: boolean; permiteConfirmar: boolean },
) {
  const plantillas = !opciones.esCom && opciones.permiteConfirmar
    ? await obtenerPlantillasActivas()
    : [];
  const visibles = filas.slice(0, MAX_TARJETAS_POR_COMANDO);
  const restantes = filas.length - visibles.length;

  for (const r of visibles) {
    await enviarTarjeta(chatId, r, { ...opciones, plantillas });
  }

  if (restantes > 0) {
    await telegramApi('sendMessage', {
      chat_id: chatId,
      text: `ℹ️ Se mostraron las primeras ${visibles.length} tarjetas. Faltan <b>${restantes}</b> más para hoy; revísalos en <a href="${URL_MODULO_WEB}">CUOM Gestión Web</a>.`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
  }
}

async function sincronizarEnvioDesdeWeb(req: Request, body: Record<string, unknown>) {
  const autorizacion = req.headers.get('Authorization') || '';
  const token = /^Bearer\s+(.+)$/i.exec(autorizacion)?.[1];
  if (!token) return { status: 401, data: { error: 'No autorizado.' } };

  const cliente = createClient(urlSupabase, anon, {
    global: { headers: { Authorization: autorizacion } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: identidad } = await cliente.auth.getUser(token);
  if (!identidad.user) return { status: 401, data: { error: 'Sesión inválida.' } };
  const { data: perfil } = await admin.from('usuarios')
    .select('rol,activo')
    .eq('auth_id', identidad.user.id)
    .maybeSingle();
  if (!perfil?.activo || perfil.rol === 'STAFF COMUNICACION') {
    return { status: 403, data: { error: 'Rol no autorizado para sincronizar envíos.' } };
  }

  const chatId = String(body.telegram_chat_id || '');
  const messageId = Number(body.telegram_message_id);
  const nombre = String(body.nombre_completo || 'Cumpleañero');
  if (!chatId || !Number.isInteger(messageId) || messageId <= 0) {
    return { status: 200, data: { ok: true, omitido: true } };
  }

  const nuevoTexto = `🎂 <b>${escaparHtml(nombre)}</b>\n✅ <b>Enviado</b> (confirmado desde CUOM Gestión Web)`;
  const respTexto = await telegramApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: nuevoTexto,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
  if (!respTexto?.ok) {
    await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: nuevoTexto,
      parse_mode: 'HTML',
    });
  }
  return { status: 200, data: { ok: true } };
}

// @ts-ignore Runtime Deno.
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const json = (datos: unknown, status = 200) => new Response(JSON.stringify(datos), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);

  try {
    const body = await req.json() as Record<string, unknown>;

    // Canal 1: sincronización web -> Telegram (autenticado por JWT).
    if (body.action === 'sincronizar_envio_web') {
      const res = await sincronizarEnvioDesdeWeb(req, body);
      return json(res.data, res.status);
    }

    // Canal 2: Webhook oficial de Telegram.
    const secretRecibido = req.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
    if (!webhookSecret || !compararSeguro(secretRecibido, webhookSecret)) {
      return json({ error: 'Webhook secret inválido.' }, 403);
    }

    // 2A. Confirmación de botón inline "✅ Marcar enviado"
    if (body.callback_query && typeof body.callback_query === 'object') {
      const cb = body.callback_query as {
        id: string;
        data?: string;
        from?: { first_name?: string; last_name?: string; username?: string };
        message?: {
          message_id: number;
          chat: { id: number | string };
          text?: string;
          caption?: string;
          photo?: unknown[];
        };
      };
      const chatId = String(cb.message?.chat?.id ?? '');
      const partes = /^env:(ALUMNO|DOCENTE|ADMINISTRATIVO):([0-9a-f-]{36}):(\d{4})$/i.exec(cb.data || '');
      if (!partes || !chatId) {
        await telegramApi('answerCallbackQuery', { callback_query_id: cb.id, text: 'Acción no válida.' });
        return json({ ok: true });
      }

      const actor = [cb.from?.first_name, cb.from?.last_name].filter(Boolean).join(' ')
        || (cb.from?.username ? `@${cb.from.username}` : 'Telegram');

      const { data: res, error } = await admin.rpc('cumpleanios_service_confirmar_envio_telegram_v1', {
        p_payload: {
          chat_id: chatId,
          persona_origen: partes[1].toUpperCase(),
          persona_id: partes[2],
          anio: Number(partes[3]),
          actor_telegram: actor,
          telegram_message_id: cb.message?.message_id ?? null,
        },
      });

      if (error || !res?.ok) {
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: String(res?.error || 'No tienes permiso para confirmar envíos.'),
          show_alert: true,
        });
        return json({ ok: true });
      }

      await telegramApi('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Felicitación marcada como enviada.',
      });
      if (cb.message?.message_id) {
        const esFoto = (Array.isArray(cb.message.photo) && cb.message.photo.length > 0)
          || typeof cb.message.caption === 'string';
        const previoRaw = esFoto ? (cb.message.caption || '🎂 Cumpleaños') : (cb.message.text || '🎂 Cumpleaños');
        const actualizado = `${escaparHtml(previoRaw)}\n\n✅ <b>Enviado</b> · confirmado por ${escaparHtml(actor)}`;

        if (esFoto) {
          await telegramApi('editMessageCaption', {
            chat_id: chatId,
            message_id: cb.message.message_id,
            caption: actualizado.slice(0, 1020),
            parse_mode: 'HTML',
          });
        } else {
          await telegramApi('editMessageText', {
            chat_id: chatId,
            message_id: cb.message.message_id,
            text: actualizado,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });
        }
      }
      return json({ ok: true });
    }

    // 2B. Comandos de texto (/hoy, /semana, /pendientes, /sin_diseno, /start, /ayuda)
    if (body.message && typeof body.message === 'object') {
      const msg = body.message as { chat?: { id?: number | string }; text?: string };
      const chatId = String(msg.chat?.id ?? '');
      const comando = String(msg.text || '').trim().split(/\s+/)[0].split('@')[0].toLowerCase();
      if (!chatId || !comando.startsWith('/')) return json({ ok: true });

      const { data: dest } = await admin.from('cumpleanios_telegram_destinos')
        .select('id,nombre,alcance,activo,permite_confirmar_envio')
        .eq('chat_id', chatId)
        .eq('activo', true)
        .maybeSingle();

      if (!dest) {
        return json({ ok: true });
      }

      const esCom = dest.alcance === 'COMUNICACION';
      const permiteConfirmar = !esCom && Boolean(dest.permite_confirmar_envio);

      if (comando === '/start' || comando === '/ayuda') {
        const descPendientes = esCom
          ? '• /pendientes — Diseños pendientes'
          : '• /pendientes — Envíos pendientes de hoy';
        await telegramApi('sendMessage', {
          chat_id: chatId,
          text: [
            `👋 <b>CUOM Gestión · Cumpleaños</b>`,
            `Alcance: <code>${escaparHtml(dest.alcance)}</code>`,
            '',
            'Comandos disponibles:',
            '• /hoy — Cumpleaños de hoy (con diseño si ya fue cargado)',
            '• /semana — Próximos cumpleaños',
            descPendientes,
            '• /sin_diseno — Próximos cumpleaños sin diseño',
          ].join('\n'),
          parse_mode: 'HTML',
        });
        return json({ ok: true });
      }

      if (comando === '/sin_diseno') {
        await enviarListaDisenosPendientes(chatId, dest.alcance);
        return json({ ok: true });
      }

      if (comando === '/hoy') {
        const { data: res, error } = await admin.rpc('cumpleanios_service_consultar_alcance_v1', {
          p_alcance: dest.alcance,
          p_filtros: { tipo: 'HOY' },
        });
        if (error) {
          await telegramApi('sendMessage', { chat_id: chatId, text: 'No se pudo consultar en este momento.' });
          return json({ ok: true });
        }
        const filas = (res?.registros || []) as RegistroServicio[];
        if (!filas.length) {
          await telegramApi('sendMessage', {
            chat_id: chatId,
            text: `🎂 <b>Cumpleaños de hoy</b>\nSin registros para este periodo.`,
            parse_mode: 'HTML',
          });
          return json({ ok: true });
        }
        await enviarTarjetasConTope(chatId, filas, { esCom, permiteConfirmar });
        return json({ ok: true });
      }

      if (comando === '/pendientes') {
        if (esCom) {
          await enviarListaDisenosPendientes(chatId, dest.alcance);
          return json({ ok: true });
        }

        const { data: res, error } = await admin.rpc('cumpleanios_service_consultar_alcance_v1', {
          p_alcance: dest.alcance,
          p_filtros: { tipo: 'HOY' },
        });
        if (error) {
          await telegramApi('sendMessage', { chat_id: chatId, text: 'No se pudo consultar en este momento.' });
          return json({ ok: true });
        }
        const filas = ((res?.registros || []) as RegistroServicio[]).filter(r => r.envio_estado !== 'ENVIADO');
        if (!filas.length) {
          await telegramApi('sendMessage', {
            chat_id: chatId,
            text: '✅ Sin envíos pendientes para hoy.',
            parse_mode: 'HTML',
          });
          return json({ ok: true });
        }
        await enviarTarjetasConTope(chatId, filas, { esCom: false, permiteConfirmar });
        return json({ ok: true });
      }

      if (comando === '/semana') {
        const { data: res, error } = await admin.rpc('cumpleanios_service_consultar_alcance_v1', {
          p_alcance: dest.alcance,
          p_filtros: { tipo: 'SEMANA' },
        });
        if (error) {
          await telegramApi('sendMessage', { chat_id: chatId, text: 'No se pudo consultar en este momento.' });
          return json({ ok: true });
        }
        const filas = (res?.registros || []) as RegistroServicio[];
        if (!filas.length) {
          await telegramApi('sendMessage', {
            chat_id: chatId,
            text: '📅 <b>Próximos cumpleaños</b>\nSin registros para este periodo.',
            parse_mode: 'HTML',
          });
          return json({ ok: true });
        }
        const lineas = ['📅 <b>Próximos cumpleaños</b>', ''];
        for (const r of filas) {
          const diseno = r.entregado_anual || r.drive_file_id ? '🎨 Listo' : '⏳ Sin diseño';
          const envio = esCom ? '' : (r.envio_estado === 'ENVIADO' ? ' · ✅ Enviado' : ' · Pendiente');
          lineas.push(`• <b>${escaparHtml(r.nombre_completo)}</b> (${escaparHtml(r.persona_origen)}, ${r.fecha_celebracion || ''}) — ${diseno}${envio}`);
        }
        for (const bloque of partirBloques(lineas)) {
          await telegramApi('sendMessage', {
            chat_id: chatId,
            text: bloque,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });
        }
      }
    }

    return json({ ok: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Error interno.' }, 500);
  }
});
