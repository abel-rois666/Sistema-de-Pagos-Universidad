import { formatearFechaCortaEs } from './fechas';
import type { RegistroCumpleanios } from './types';

export const VARIABLES_PLANTILLA = ['nombre', 'subtitulo', 'clave', 'fecha'] as const;
const VARIABLES_VALIDAS = new Set<string>(VARIABLES_PLANTILLA);

export function validarPlantillaMensaje(texto: string, min = 10, max = 2000): string | null {
  const limpio = texto.trim();
  if (limpio.length < min || limpio.length > max) {
    return `El mensaje debe tener entre ${min} y ${max} caracteres.`;
  }
  const desconocidas = [...limpio.matchAll(/\{([^{}]+)\}/g)]
    .map(m => m[1].trim())
    .filter(v => !VARIABLES_VALIDAS.has(v));
  if (desconocidas.length > 0) {
    return `Variable no disponible: {${desconocidas[0]}}. Usa {nombre}, {subtitulo}, {clave} o {fecha}.`;
  }
  return null;
}

export function renderizarPlantilla(
  cuerpo: string,
  registro: Pick<RegistroCumpleanios, 'nombre_completo' | 'subtitulo' | 'clave' | 'fecha_celebracion'>,
): string {
  return cuerpo
    .replace(/\{nombre\}/g, registro.nombre_completo || '')
    .replace(/\{subtitulo\}/g, registro.subtitulo || '')
    .replace(/\{clave\}/g, registro.clave || '')
    .replace(/\{fecha\}/g, formatearFechaCortaEs(registro.fecha_celebracion));
}
