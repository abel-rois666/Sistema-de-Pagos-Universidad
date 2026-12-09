import type { jsPDF } from 'jspdf';
import garamondUrl from './assets/fuentes/EBGaramond-Bold.ttf?url';
import goticaRegularUrl from './assets/fuentes/URWGothic-Book.ttf?url';
import goticaNegritaUrl from './assets/fuentes/URWGothic-Demi.ttf?url';

export const FUENTE_ENCABEZADO_TITULO = 'EBGaramond-Bold';
export const FUENTE_TEXTO_TITULO = 'URWGothic-Book';
export const FUENTE_NEGRITA_TITULO = 'URWGothic-Demi';

const ARCHIVOS = [
  { archivo: 'EBGaramond-Bold.ttf', url: garamondUrl, familia: FUENTE_ENCABEZADO_TITULO, estilo: 'bold' },
  { archivo: 'URWGothic-Book.ttf', url: goticaRegularUrl, familia: FUENTE_TEXTO_TITULO, estilo: 'normal' },
  { archivo: 'URWGothic-Demi.ttf', url: goticaNegritaUrl, familia: FUENTE_NEGRITA_TITULO, estilo: 'bold' },
] as const;

export type FuentesTitulo = Array<typeof ARCHIVOS[number] & { datos: string }>;

export async function cargarFuentesTitulo(): Promise<FuentesTitulo> {
  return Promise.all(ARCHIVOS.map(async fuente => {
    const respuesta = await fetch(fuente.url);
    if (!respuesta.ok) throw new Error('No se pudieron cargar las fuentes del título.');
    const archivo = await respuesta.blob();
    const datos = await new Promise<string>((resolver, rechazar) => {
      const lector = new FileReader();
      lector.onload = () => resolver(String(lector.result).split(',')[1]);
      lector.onerror = () => rechazar(new Error('No se pudieron leer las fuentes del título.'));
      lector.readAsDataURL(archivo);
    });
    return { ...fuente, datos };
  }));
}

export function registrarFuentesTitulo(pdf: jsPDF, fuentes: FuentesTitulo) {
  for (const { archivo, familia, estilo, datos } of fuentes) {
    pdf.addFileToVFS(archivo, datos);
    pdf.addFont(archivo, familia, estilo);
  }
}
