export const MEDIO_NO_ESPECIFICO = 'NO_ESPECIFICO';

export const MEDIOS_CONOCIMIENTO_ESCUELA = [
  { value: MEDIO_NO_ESPECIFICO, label: 'No especificó' },
  { value: 'CERCANIA_DOMICILIO', label: 'Cercanía con domicilio' },
  { value: 'DESAYUNO_INFORMATIVO', label: 'Desayuno informativo' },
  { value: 'FACEBOOK', label: 'Facebook' },
  { value: 'FERIA_PROFESIOGRAFICA', label: 'Feria profesiográfica' },
  { value: 'INSTAGRAM', label: 'Instagram' },
  { value: 'PAGINA_WEB', label: 'Página web' },
  { value: 'PLATICA_INFORMATIVA_BACHILLERATO', label: 'Plática informativa en bachillerato' },
  { value: 'RECOMENDACION', label: 'Recomendación' },
  { value: 'TIKTOK', label: 'TikTok' },
  { value: 'YOUTUBE', label: 'YouTube' },
] as const;

export type MedioConocimientoEscuela = typeof MEDIOS_CONOCIMIENTO_ESCUELA[number]['value'];

export function esMedioConocimientoEscuela(valor: string): valor is MedioConocimientoEscuela {
  return MEDIOS_CONOCIMIENTO_ESCUELA.some(opcion => opcion.value === valor);
}

export function esSeleccionMediosValida(seleccion: readonly string[]): boolean {
  return seleccion.every(esMedioConocimientoEscuela)
    && new Set(seleccion).size === seleccion.length
    && (seleccion.length <= 1 || !seleccion.includes(MEDIO_NO_ESPECIFICO));
}

export function cambiarMedioSeleccionado(
  seleccion: readonly MedioConocimientoEscuela[],
  medio: MedioConocimientoEscuela,
  marcado: boolean,
): MedioConocimientoEscuela[] {
  if (!marcado) return seleccion.filter(valor => valor !== medio);
  if (medio === MEDIO_NO_ESPECIFICO) return [medio];
  if (seleccion.includes(MEDIO_NO_ESPECIFICO) || seleccion.includes(medio)) return [...seleccion];
  return [...seleccion, medio];
}
