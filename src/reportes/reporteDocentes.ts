import { compararDirectorio, textoDirectorio } from '../personal/directorio';
import type { PerfilPersonal } from '../personal/types';
import type { Docente } from '../types';
import { toTitleCase } from '../utils';

export const COLUMNAS_REPORTE_DOCENTES = [
  { id: 'nombre', titulo: 'Nombre completo' },
  { id: 'telefono', titulo: 'Teléfono' },
  { id: 'email', titulo: 'Correo electrónico' },
  { id: 'rfc', titulo: 'RFC' },
  { id: 'curp', titulo: 'CURP' },
  { id: 'formacion', titulo: 'Formación principal' },
] as const;

export type ColumnaReporteDocentes = (typeof COLUMNAS_REPORTE_DOCENTES)[number];
export type EstadoReporteDocentes = 'activos' | 'noActivos';
export type DetalleReporteDocente = { telefono: string; formacion: string };

export function filtrarDocentesReporte(
  docentes: readonly Docente[],
  estados: readonly EstadoReporteDocentes[],
  orden: 'asc' | 'desc',
) {
  return docentes
    .filter(docente => estados.includes(textoDirectorio(docente.estatus) === 'activo' ? 'activos' : 'noActivos'))
    .sort((a, b) => {
      const comparacion = compararDirectorio(a.nombre_completo, b.nombre_completo);
      return (orden === 'asc' ? comparacion : -comparacion) || a.id.localeCompare(b.id);
    });
}

export function detalleReporteDocente(perfil: Pick<PerfilPersonal, 'academicos' | 'datos'>): DetalleReporteDocente {
  const principal = perfil.academicos.find(formacion => formacion.principal && !formacion.archivado);
  return {
    telefono: perfil.datos.telefono?.trim() || '',
    formacion: [principal?.nivel?.trim(), principal?.programa?.trim()].filter(Boolean).join(' · '),
  };
}

export function valoresReporteDocente(docente: Docente, detalle?: DetalleReporteDocente) {
  return {
    nombre: toTitleCase(docente.nombre_completo),
    telefono: detalle?.telefono,
    email: docente.email,
    rfc: docente.rfc,
    curp: docente.curp,
    formacion: detalle?.formacion,
  };
}

export async function prepararPdfReporteDocentes(
  docentes: readonly Docente[],
  columnas: readonly ColumnaReporteDocentes[],
  detalles: ReadonlyMap<string, DetalleReporteDocente>,
  contexto: string,
) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: columnas.length > 3 ? 'landscape' : 'portrait', format: 'a4' });
  const margen = 14;
  autoTable(doc, {
    head: [columnas.map(columna => columna.titulo)],
    body: docentes.map(docente => {
      const valores = valoresReporteDocente(docente, detalles.get(docente.id));
      return columnas.map(columna => valores[columna.id]?.trim() || '—');
    }),
    margin: { top: 29, bottom: 16, left: margen, right: margen },
    styles: { fontSize: 9, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [20, 86, 227] },
    rowPageBreak: 'avoid',
    didDrawPage: ({ pageNumber }) => {
      doc.setTextColor(23, 32, 51);
      doc.setFontSize(15);
      doc.setFont('helvetica', 'bold');
      doc.text('Listado de docentes', margen, 14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(`${contexto} · ${docentes.length} docentes`, margen, 21);
      doc.text(`Página ${pageNumber}`, doc.internal.pageSize.getWidth() - margen, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
    },
  });
  return doc;
}
