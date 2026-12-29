import type { OrigenPersonaCumple, RegistroCumpleanios, Regla29Feb } from './types';

const MESES_CORTOS = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
] as const;

export const MESES_NOMBRES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
] as const;

export function obtenerFechaHoyCdmx(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

export function esAnioBisiesto(anio: number): boolean {
  return anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function diasEnMes(anio: number, mes: number): number {
  if (mes === 2) return esAnioBisiesto(anio) ? 29 : 28;
  return [4, 6, 9, 11].includes(mes) ? 30 : 31;
}

export function calcularFechaCelebracion(
  fechaNacimiento: string | null | undefined,
  anio: number,
  regla29: Regla29Feb = '28_FEB',
): string | null {
  if (!fechaNacimiento) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaNacimiento.trim());
  if (!m) return null;
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  if (mes === 2 && dia === 29 && !esAnioBisiesto(anio)) {
    return regla29 === '1_MAR' ? `${anio}-03-01` : `${anio}-02-28`;
  }
  if (dia > diasEnMes(anio, mes)) return null;
  return `${anio}-${pad2(mes)}-${pad2(dia)}`;
}

function aEpochDiaUtc(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.floor(utc / 86_400_000);
}

/**
 * Calcula los días restantes hasta la próxima celebración, cruzando correctamente diciembre → enero.
 */
export function calcularDiasRestantes(
  fechaNacimiento: string | null | undefined,
  fechaHoyIso: string,
  regla29: Regla29Feb = '28_FEB',
): number | null {
  const hoyDia = aEpochDiaUtc(fechaHoyIso);
  if (hoyDia === null || !fechaNacimiento) return null;
  const anioActual = Number(fechaHoyIso.slice(0, 4));
  const celActual = calcularFechaCelebracion(fechaNacimiento, anioActual, regla29);
  if (!celActual) return null;
  const diaActual = aEpochDiaUtc(celActual);
  if (diaActual === null) return null;
  if (diaActual >= hoyDia) return diaActual - hoyDia;

  const celSiguiente = calcularFechaCelebracion(fechaNacimiento, anioActual + 1, regla29);
  if (!celSiguiente) return null;
  const diaSiguiente = aEpochDiaUtc(celSiguiente);
  return diaSiguiente === null ? null : diaSiguiente - hoyDia;
}

export function extraerFechaNacimientoCurp(
  curp: string | null | undefined,
  anioReferencia: number = Number(obtenerFechaHoyCdmx().slice(0, 4)),
): string | null {
  const limpio = (curp || '').trim().toUpperCase();
  if (!/^[A-Z]{4}\d{6}[HM][A-Z]{5}[0-9A-Z]\d$/.test(limpio)) return null;
  const aa = Number(limpio.slice(4, 6));
  const mm = Number(limpio.slice(6, 8));
  const dd = Number(limpio.slice(8, 10));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const anio = 2000 + aa <= anioReferencia ? 2000 + aa : 1900 + aa;
  if (dd > diasEnMes(anio, mm)) return null;
  return `${anio}-${pad2(mm)}-${pad2(dd)}`;
}

export function formatearFechaCortaEs(iso: string | null | undefined): string {
  if (!iso) return 'Sin fecha';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  const dia = Number(m[3]);
  const mesIdx = Number(m[2]) - 1;
  if (mesIdx < 0 || mesIdx > 11) return iso;
  return `${dia} ${MESES_CORTOS[mesIdx]}`;
}

export function formatearFechaCumpleaniosTabla(
  iso: string | null | undefined,
  anioRegistro?: number | null,
  anioReferencia?: number | null,
): string {
  if (!iso) return 'Sin fecha';
  const corta = formatearFechaCortaEs(iso);
  if (
    typeof anioRegistro === 'number'
    && typeof anioReferencia === 'number'
    && anioRegistro !== anioReferencia
  ) {
    return `${corta} ${anioRegistro}`;
  }
  return corta;
}

export function formatearEtiquetaDiasCumpleanios(
  dias: number | null,
): { texto: string; tono: 'neutra' | 'ok' | 'alerta' | 'secundario' } {
  if (dias === null) return { texto: 'Sin fecha', tono: 'neutra' };
  if (dias === 0) return { texto: 'Hoy', tono: 'ok' };
  if (dias > 0 && dias <= 7) {
    return { texto: dias === 1 ? 'En 1 día' : `En ${dias} días`, tono: 'alerta' };
  }
  if (dias > 7) return { texto: `En ${dias} días`, tono: 'secundario' };
  if (dias === -1) return { texto: 'Ayer', tono: 'neutra' };
  return { texto: `Hace ${Math.abs(dias)} días`, tono: 'secundario' };
}

export type OrdenCumpleanios = 'inteligente' | 'fecha_asc' | 'fecha_desc';

export function generarOpcionesAniosCumpleanios(
  anioActual: number,
  anioSeleccionado?: number,
): number[] {
  const conjunto = new Set<number>([
    anioActual + 1,
    anioActual,
    anioActual - 1,
    anioActual - 2,
  ]);
  if (typeof anioSeleccionado === 'number' && Number.isInteger(anioSeleccionado) && anioSeleccionado >= 2020 && anioSeleccionado <= 2100) {
    conjunto.add(anioSeleccionado);
  }
  return [...conjunto].sort((a, b) => b - a);
}

export function ordenarRegistrosCumpleanios<
  T extends Pick<RegistroCumpleanios, 'fecha_celebracion' | 'dias_restantes' | 'nombre_completo'>,
>(registros: T[], orden: OrdenCumpleanios): T[] {
  const compararNombre = (a: T, b: T) => (a.nombre_completo || '').localeCompare(b.nombre_completo || '', 'es');

  const compararPorFecha = (a: T, b: T, direccion: 'asc' | 'desc') => {
    const aFecha = a.fecha_celebracion;
    const bFecha = b.fecha_celebracion;
    if (!aFecha && !bFecha) return compararNombre(a, b);
    if (!aFecha) return 1;
    if (!bFecha) return -1;
    const cmp = direccion === 'asc'
      ? aFecha.localeCompare(bFecha)
      : bFecha.localeCompare(aFecha);
    return cmp !== 0 ? cmp : compararNombre(a, b);
  };

  if (orden === 'fecha_asc') {
    return [...registros].sort((a, b) => compararPorFecha(a, b, 'asc'));
  }
  if (orden === 'fecha_desc') {
    return [...registros].sort((a, b) => compararPorFecha(a, b, 'desc'));
  }

  // Modo inteligente:
  // Si no hay ningún cumpleaños vigente ni próximo (todos con fecha ya pasaron),
  // se muestran en orden cronológico ascendente (ej. 10 dic -> 23 dic -> 24 dic -> 26 dic).
  const hayVigentesOProximos = registros.some(r => r.dias_restantes !== null && r.dias_restantes >= 0);
  if (!hayVigentesOProximos) {
    return [...registros].sort((a, b) => compararPorFecha(a, b, 'asc'));
  }

  return [...registros].sort((a, b) => {
    const grupoA = a.dias_restantes === null ? 2 : a.dias_restantes >= 0 ? 0 : 1;
    const grupoB = b.dias_restantes === null ? 2 : b.dias_restantes >= 0 ? 0 : 1;
    if (grupoA !== grupoB) return grupoA - grupoB;
    if (grupoA === 0) {
      const diff = (a.dias_restantes as number) - (b.dias_restantes as number);
      return diff !== 0 ? diff : compararNombre(a, b);
    }
    if (grupoA === 1) {
      const diff = -(a.dias_restantes as number) - -(b.dias_restantes as number);
      return diff !== 0 ? diff : compararNombre(a, b);
    }
    return compararNombre(a, b);
  });
}

export function deduplicarPorPersona<
  T extends { persona_origen: OrigenPersonaCumple; persona_id: string; es_doble_funcion?: boolean },
>(registros: T[]): T[] {
  const mapa = new Map<string, T>();
  for (const reg of registros) {
    const clave = reg.persona_id;
    const previo = mapa.get(clave);
    if (!previo) {
      mapa.set(clave, reg);
      continue;
    }
    // Si una persona tiene doble función (docente + administrativo), se conserva como DOCENTE.
    if (previo.persona_origen === 'ADMINISTRATIVO' && reg.persona_origen === 'DOCENTE') {
      mapa.set(clave, { ...reg, es_doble_funcion: true });
    } else if (previo.persona_origen === 'DOCENTE' && reg.persona_origen === 'ADMINISTRATIVO') {
      mapa.set(clave, { ...previo, es_doble_funcion: true });
    }
  }
  return [...mapa.values()];
}

export function origenesPermitidosPorRol(rol: string): OrigenPersonaCumple[] {
  switch (rol) {
    case 'ADMINISTRADOR':
    case 'STAFF COMUNICACION':
      return ['ALUMNO', 'DOCENTE', 'ADMINISTRATIVO'];
    case 'COORDINADOR RECURSOS HUMANOS':
      return ['ADMINISTRATIVO'];
    case 'COORDINADOR CONTROL ESCOLAR':
      return ['ALUMNO'];
    case 'COORDINADOR ACADEMICO':
      return ['DOCENTE'];
    default:
      return [];
  }
}

/**
 * Replica en cliente la matriz de permisos y sanitización de privacidad de la RPC.
 * El blindaje real siempre reside en PostgreSQL y Edge Functions.
 */
export function filtrarRegistrosPorRol(registros: RegistroCumpleanios[], rol: string): RegistroCumpleanios[] {
  const permitidos = new Set(origenesPermitidosPorRol(rol));
  const esComunicacion = rol === 'STAFF COMUNICACION';
  return deduplicarPorPersona(registros)
    .filter(r => {
      if (!permitidos.has(r.persona_origen)) return false;
      if (rol === 'COORDINADOR RECURSOS HUMANOS' && r.es_doble_funcion) return false;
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
