import type { AlcanceTelegram, DisenoCumpleanios, OrigenPersonaCumple, RegistroCumpleanios } from './types';

export const ALCANCES_TELEGRAM = [
  'ADMIN',
  'RH',
  'CONTROL_ESCOLAR',
  'ACADEMICO',
  'DOCENTES',
  'COMUNICACION',
] as const satisfies readonly AlcanceTelegram[];

export const ETIQUETAS_ALCANCE_TELEGRAM: Record<AlcanceTelegram, string> = {
  ADMIN: 'Administración (todos)',
  RH: 'Recursos Humanos (solo admin puros)',
  CONTROL_ESCOLAR: 'Control Escolar (solo alumnos)',
  ACADEMICO: 'Académico (docentes y alumnos)',
  DOCENTES: 'Solo docentes',
  COMUNICACION: 'Comunicación (sin teléfonos ni envíos)',
};

const SET_ALCANCES = new Set<string>(ALCANCES_TELEGRAM);

export function esAlcanceTelegramValido(valor: string): valor is AlcanceTelegram {
  return SET_ALCANCES.has(valor);
}

/**
 * Replica en cliente la regla exacta de correspondencia persona_origen <-> alcance
 * validada por las RPCs cumpleanios_service_consultar_alcance_v1 y
 * cumpleanios_service_confirmar_envio_telegram_v1.
 */
export function origenPermitidoEnAlcanceTelegram(
  alcance: AlcanceTelegram,
  origen: OrigenPersonaCumple,
): boolean {
  switch (alcance) {
    case 'ADMIN':
    case 'COMUNICACION':
      return origen === 'ALUMNO' || origen === 'DOCENTE' || origen === 'ADMINISTRATIVO';
    case 'RH':
      return origen === 'ADMINISTRATIVO';
    case 'CONTROL_ESCOLAR':
      return origen === 'ALUMNO';
    case 'ACADEMICO':
      return origen === 'DOCENTE' || origen === 'ALUMNO';
    case 'DOCENTES':
      return origen === 'DOCENTE';
    default:
      return false;
  }
}

export function puedeConfirmarEnvioEnAlcanceTelegram(
  alcance: AlcanceTelegram,
  permiteConfirmar: boolean,
  origen: OrigenPersonaCumple,
): boolean {
  if (alcance === 'COMUNICACION' || !permiteConfirmar) return false;
  return origenPermitidoEnAlcanceTelegram(alcance, origen);
}

export function construirCallbackEnvioTelegram(
  origen: OrigenPersonaCumple,
  personaId: string,
  anio: number,
): string {
  return `env:${origen}:${personaId}:${anio}`;
}

/**
 * Un diseño tiene vista previa disponible si reside en Google Drive
 * (almacén único actual) o si conserva una copia legada en Storage.
 */
export function tieneVistaPreviaDiseno(
  diseno: Pick<DisenoCumpleanios, 'drive_file_id' | 'storage_path'> | null | undefined,
): boolean {
  return Boolean(diseno?.drive_file_id || diseno?.storage_path);
}

export function filtrarRegistrosPorAlcanceTelegram(
  registros: RegistroCumpleanios[],
  alcance: AlcanceTelegram,
): RegistroCumpleanios[] {
  const esComunicacion = alcance === 'COMUNICACION';
  return registros
    .filter(r => {
      if (!origenPermitidoEnAlcanceTelegram(alcance, r.persona_origen)) return false;
      if (alcance === 'RH' && r.es_doble_funcion) return false;
      return true;
    })
    .map(r => (esComunicacion
      ? {
          ...r,
          telefono: null,
          whatsapp_telefono: null,
          email: null,
          curp: null,
          envio: null,
          no_felicitar: false,
          motivo_no_felicitar: null,
        }
      : r));
}
