import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import marcaDgp from './marca-dgp.png';
import type { AppConfig } from '../../types';
import { formatearCreditos } from '../../utils/presentacionHistorial';
import { cicloMateria, fechaCortaDocumento, observacionMateria, prepararHistorial, type ExpedienteDocumento } from './dominio';
import type { DatosEmision } from './pdf';

const mm = (puntos: number) => puntos * 25.4 / 72;
const MARGEN = mm(51.3);
const DERECHA = mm(543);
const COLUMNAS = [51.3, 253.6, 287.6, 339, 438.4, 489.6, 543].map(mm);
const MARGEN_SUPERIOR_TABLA = mm(258.6);

export async function crearPdfHistorialDgp(expediente: ExpedienteDocumento, config: AppConfig, emision: DatosEmision) {
  const { alumno, programa: { plan } } = expediente;
  const { filas, promedio } = prepararHistorial(expediente, true);
  if (!filas.length) throw new Error('El programa aún no tiene asignaturas acreditadas.');
  const respuesta = await fetch(marcaDgp, { signal: AbortSignal.timeout(8000) });
  if (!respuesta.ok) throw new Error('No se pudo cargar el membrete del formato DGP.');
  const marca = new Uint8Array(await respuesta.arrayBuffer());
  const pdf = new jsPDF({ unit: 'mm', format: [mm(595.32), mm(841.92)], compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: 'Historial Académico', creator: 'Control Escolar CUOM' });

  const ficha: string[][] = [
    ['Campus:', 'ÚNICO'],
    ['Alumno:', alumno.nombre_completo],
    ['CURP:', alumno.curp || '', 'Matrícula:', alumno.matricula || ''],
    ['Nivel de estudios', plan.carrera.nivel_educativo?.toLocaleUpperCase('es') || '', 'Promedio:', promedio || ''],
    ['Carrera:', plan.carrera.nombre, 'Clave de carrera:', plan.carrera.clave || '', 'Clave de plan:', plan.clave_legado],
    ['Número RVOE:', plan.rvoe || '', 'Fecha RVOE:', fechaCortaDocumento(plan.fecha_rvoe)],
    ['Entidad Federativa:', config.nombreEntidadUniversidad || emision.ciudad, 'Fecha:', fechaCortaDocumento(emision.fecha)],
  ];
  const cabecera = () => {
    pdf.addImage(marca, 'PNG', mm(51), mm(63.6), mm(220.6), mm(68.5));
    pdf.setFont('helvetica', 'bold').setFontSize(11.2).setTextColor('#111111');
    pdf.text('CENTRO UNIVERSITARIO ORIENTE DE MÉXICO', DERECHA, mm(102.5), { align: 'right' });
    pdf.setFontSize(10.9).text('Historial Académico', (DERECHA + MARGEN) / 2, mm(153.4), { align: 'center' });
    pdf.setDrawColor('#333333').setLineWidth(mm(0.8)).line(MARGEN, mm(157.1), DERECHA, mm(157.1));

    const inicio = mm(170);
    const alto = mm(9.85);
    const limites = [51.3, 122, 339, 399, 438.4, 489.6, 543].map(mm);
    pdf.setLineWidth(mm(0.45)).setDrawColor('#111111');
    for (const [i, fila] of ficha.entries()) {
      const y = inicio + i * alto;
      const bordes = [...limites.slice(0, fila.length), DERECHA];
      for (const [j, valor] of fila.entries()) {
        const x = bordes[j], ancho = bordes[j + 1] - x;
        pdf.rect(x, y, ancho, alto);
        pdf.setFont('helvetica', j % 2 === 0 ? 'bold' : 'normal').setFontSize(7.6);
        if (!valor) continue;
        const medir = pdf.getTextWidth(valor);
        if (medir > ancho - 1.5) pdf.setFontSize(7.6 * (ancho - 1.5) / medir);
        pdf.text(valor, j % 2 === 0 ? x + ancho - 0.7 : x + 0.7, y + mm(7.4),
          { align: j % 2 === 0 ? 'right' : 'left' });
      }
    }
  };

  autoTable(pdf, {
    margin: { left: MARGEN, right: pdf.internal.pageSize.getWidth() - DERECHA, top: MARGEN_SUPERIOR_TABLA, bottom: mm(74) },
    startY: MARGEN_SUPERIOR_TABLA,
    theme: 'grid', rowPageBreak: 'avoid', showHead: 'everyPage', willDrawPage: cabecera,
    head: [['ASIGNATURA', 'CICLO', 'CALIFICACIÓN', 'TIPO ASIGNATURA', 'CRÉDITOS', 'OBSERVACIÓN']],
    body: filas.map(fila => [fila.asignaturas.nombre, cicloMateria(fila) || '—',
      fila.calificacion_final === 10 ? '10' : fila.calificacion_final!.toFixed(2),
      fila.asignaturas.clasificacion_nombre || '—', formatearCreditos(fila.asignaturas.creditos), observacionMateria(fila)]),
    styles: { font: 'helvetica', fontSize: 7.6, textColor: '#111111', lineColor: '#111111', lineWidth: mm(0.55),
      cellPadding: { top: mm(0.55), bottom: mm(0.55), left: mm(1.4), right: mm(1.4) }, valign: 'middle' },
    headStyles: { fillColor: '#e7e7e7', textColor: '#111111', fontSize: 7, halign: 'center',
      cellPadding: { top: mm(0.55), bottom: mm(0.55), left: mm(0.55), right: mm(0.55) } },
    columnStyles: Object.fromEntries(COLUMNAS.slice(0, -1).map((x, i) =>
      [i, { cellWidth: COLUMNAS[i + 1] - x, halign: i ? 'center' : 'left' }])),
  });
  const total = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= total; pagina++) {
    pdf.setPage(pagina);
    pdf.setFont('helvetica', 'normal').setFontSize(6.5).setTextColor('#111111');
    pdf.text(`${pagina} de ${total}`, DERECHA, mm(810), { align: 'right' });
  }
  return pdf;
}
