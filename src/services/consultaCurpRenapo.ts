const HOST_CURP = 'curp-mexico1.p.rapidapi.com';
const TIEMPO_ESPERA_CURP_MS = 10_000;

const mensajesError = {
  no_encontrada: 'CURP no encontrada en RENAPO.',
  no_coincide: 'Los datos de RENAPO no coinciden con los del alumno.',
  tiempo_agotado: 'La consulta a RENAPO agotó el tiempo de espera. Intenta de nuevo.',
  conexion: 'No se pudo conectar al servicio de CURP. Intenta de nuevo.',
  servicio: 'El servicio de CURP no pudo confirmar la consulta. Intenta más tarde.',
};

type MotivoErrorCurp = keyof typeof mensajesError;
export type EstadoConsultaCurp = 'idle' | 'ok' | MotivoErrorCurp;

export class ErrorConsultaCurp extends Error {
  constructor(readonly motivo: MotivoErrorCurp) {
    super(mensajesError[motivo]);
  }
}

export function motivoErrorCurp(error: unknown): MotivoErrorCurp {
  return error instanceof ErrorConsultaCurp ? error.motivo : 'servicio';
}

export function mensajeErrorCurp(estado: EstadoConsultaCurp): string | undefined {
  return estado === 'idle' || estado === 'ok' ? undefined : mensajesError[estado];
}

interface DatosProveedorCurp {
  curp?: string;
  CURP?: string;
  primerApellido?: string;
  apellidoPaterno?: string;
  primer_apellido?: string;
  nombres?: string;
  nombre?: string;
  error?: boolean | string;
  message?: string;
  mensaje?: string;
  status?: string;
  code?: string;
  data?: DatosProveedorCurp;
  result?: DatosProveedorCurp;
}

export async function consultarCurpRenapo(curp: string, apiKey: string) {
  const signal = AbortSignal.timeout(TIEMPO_ESPERA_CURP_MS);
  let respuesta: Response;
  try {
    respuesta = await fetch(`https://${HOST_CURP}/porCurp/${encodeURIComponent(curp)}`, {
      headers: { 'x-rapidapi-host': HOST_CURP, 'x-rapidapi-key': apiKey, 'Content-Type': 'application/json' },
      signal,
    });
  } catch {
    throw new ErrorConsultaCurp(signal.aborted ? 'tiempo_agotado' : 'conexion');
  }

  if (respuesta.status === 408 || respuesta.status === 504) {
    throw new ErrorConsultaCurp('tiempo_agotado');
  }
  if (!respuesta.ok && ![400, 404, 422].includes(respuesta.status)) {
    throw new ErrorConsultaCurp('servicio');
  }

  let datos: DatosProveedorCurp | null;
  try {
    datos = await respuesta.json();
  } catch {
    throw new ErrorConsultaCurp(signal.aborted ? 'tiempo_agotado' : 'servicio');
  }
  const detalle = [datos?.message, datos?.mensaje, datos?.error, datos?.code]
    .filter(valor => typeof valor === 'string').join(' ').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\bcurp_not_found\b|\bcurp no (?:encontrada|localizada|existe)\b|\bno se (?:encontro|localizo)\b.{0,35}\b(?:curp|registro)\b/.test(detalle)) {
    throw new ErrorConsultaCurp('no_encontrada');
  }
  if (!respuesta.ok || datos?.error || (typeof datos?.status === 'string' && datos.status.toLowerCase() === 'error')) {
    throw new ErrorConsultaCurp('servicio');
  }

  const curpRecibida = datos?.curp ?? datos?.data?.curp ?? datos?.result?.curp ?? datos?.CURP;
  const curpOficial = typeof curpRecibida === 'string' && /^[a-z0-9]{16,18}$/i.test(curpRecibida)
    ? curpRecibida.toUpperCase()
    : undefined;
  const apellido = datos?.primerApellido ?? datos?.apellidoPaterno ?? datos?.primer_apellido ?? datos?.data?.primerApellido;
  const nombre = datos?.nombres ?? datos?.nombre ?? datos?.data?.nombres;
  const ap1API = typeof apellido === 'string' ? apellido.trim() : '';
  const nombreAPI = typeof nombre === 'string' ? nombre.trim() : '';
  if (!curpOficial && !ap1API && !nombreAPI) {
    throw new ErrorConsultaCurp('servicio');
  }
  return { curpOficial, ap1API, nombreAPI };
}
