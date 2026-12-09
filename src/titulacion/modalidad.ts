/** Tesis y Tesina son las modalidades con examen profesional. */
export function esModalidadExamen(modalidad?: string | null): boolean {
  const texto = modalidad?.trim().toUpperCase() || '';
  return texto.includes('TESIS') || texto.includes('TESINA');
}

export function idModalidadTitulo(modalidad?: string | null): string {
  const texto = modalidad?.trim().toUpperCase() || '';
  if (esModalidadExamen(texto)) return '1';
  if (texto.includes('RENDIMIENTO') || texto.includes('PROMEDIO')) return '2';
  if (texto.includes('POSGRADO')) return '3';
  if (texto.includes('EXPERIENCIA LABORAL')) return '4';
  if (texto.includes('CENEVAL')) return '5';
  return texto ? '6' : '';
}
