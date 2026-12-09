import type { jsPDF } from 'jspdf';
import { create as crearQr } from 'qrcode';

/** Dibujo vectorial con cuatro módulos blancos de margen, también pulsable en el PDF. */
export function dibujarQrPdf(pdf: jsPDF, url: string, x: number, y: number, lado: number) {
  const { modules } = crearQr(url, { errorCorrectionLevel: 'M' });
  const unidad = lado / (modules.size + 8);
  pdf.setFillColor('#ffffff').rect(x, y, lado, lado, 'F').setFillColor('#111111');
  for (let fila = 0; fila < modules.size; fila++) {
    for (let columna = 0; columna < modules.size; columna++) {
      if (modules.get(fila, columna)) pdf.rect(x + (columna + 4) * unidad, y + (fila + 4) * unidad, unidad, unidad, 'F');
    }
  }
  pdf.link(x, y, lado, lado, { url });
}
