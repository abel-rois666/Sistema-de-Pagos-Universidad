export const TIPOS_EXPEDICION = {
  ESTANDAR: 'Constancia de estudios estándar',
  ESPECIAL: 'Constancia de estudios especial',
  PERSONALIZADA: 'Constancia personalizada',
  HISTORIAL_ALUMNO: 'Historial académico para el alumno',
} as const;

export type TipoExpedicion = keyof typeof TIPOS_EXPEDICION;
export interface IdentificacionExpedicion {
  nombre_completo: string | null;
  matricula: string | null;
  licenciatura: string | null;
}
export interface ValidezExpedicion {
  tipo: TipoExpedicion;
  folio: string | null;
  fecha_expedicion: string;
  vigente: boolean;
  nombre_completo?: string | null;
  matricula?: string | null;
  licenciatura?: string | null;
}
export interface ExpedicionAcademica extends ValidezExpedicion {
  codigo: string;
  archivo_hasta?: string | null;
}
export interface VerificacionPdf { codigo: string; url: string }

const UUID_ALEATORIO = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const codigoExpedicionValido = (codigo: string) => UUID_ALEATORIO.test(codigo);

export function referenciaExpedicion(codigo: string) {
  const caracteres = codigo.replace(/-/g, '').toUpperCase();
  return `${caracteres.slice(0, 4)}-${caracteres.slice(4, 8)}-${caracteres.slice(-4)}`;
}

export function direccionVerificacion(urlAplicacion: string, codigo: string): string {
  if (!codigoExpedicionValido(codigo)) throw new Error('El identificador de expedición no es válido.');
  const url = new URL(urlAplicacion);
  url.search = '';
  url.hash = `/validar-documento/${codigo.toLowerCase()}`;
  return url.href;
}

export function esValidezExpedicion(valor: unknown): valor is ValidezExpedicion {
  if (!valor || typeof valor !== 'object') return false;
  const registro = valor as Partial<ValidezExpedicion>;
  return typeof registro.tipo === 'string' && Object.hasOwn(TIPOS_EXPEDICION, registro.tipo)
    && (registro.folio === null || typeof registro.folio === 'string')
    && typeof registro.fecha_expedicion === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(registro.fecha_expedicion)
    && typeof registro.vigente === 'boolean'
    && [registro.nombre_completo, registro.matricula, registro.licenciatura]
      .every(dato => dato == null || typeof dato === 'string');
}
