import { codigoExpedicionValido, esValidezExpedicion, type ValidezExpedicion } from './verificacion';

export type ConsultaPublica =
  | { estado: 'inexistente' | 'error' | 'presupuesto' }
  | { estado: 'encontrado'; registro: ValidezExpedicion }
  | { estado: 'frecuencia'; reintentarEn: number }
  | { estado: 'desafio'; siteKey: string };

export async function consultarExpedicionPublica(codigo: string, signal: AbortSignal, token?: string): Promise<ConsultaPublica> {
  if (!codigoExpedicionValido(codigo)) return { estado: 'inexistente' };
  const respuesta = await fetch('/api/verificar-documento', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codigo: codigo.toLowerCase(), token }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  const datos = await respuesta.json().catch(() => null);
  if (respuesta.status === 429) {
    if (datos?.error === 'desafio' && typeof datos.siteKey === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(datos.siteKey)) {
      return { estado: 'desafio', siteKey: datos.siteKey };
    }
    const segundos = Math.min(120, Math.max(1, Number(respuesta.headers.get('Retry-After')) || 60));
    return { estado: 'frecuencia', reintentarEn: Date.now() + segundos * 1000 };
  }
  if (respuesta.status === 503 && datos?.error === 'presupuesto') return { estado: 'presupuesto' };
  if (!respuesta.ok) return { estado: 'error' };
  if (datos?.registro === null) return { estado: 'inexistente' };
  if (!esValidezExpedicion(datos?.registro)) return { estado: 'error' };
  return { estado: 'encontrado', registro: datos.registro };
}
