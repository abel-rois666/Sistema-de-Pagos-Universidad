import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import type { AppConfig } from '../../types';
import type { FirmanteEscolar } from '../../services/firmantesEscolaresService';
import escudoCuom from '../../titulacion/documentos/assets/escudo-cuom.jpg';
import { formatearCreditos } from '../../utils/presentacionHistorial';
import { dibujarQrPdf } from '../../lib/pdfQr';
import {
  cicloMateria, esExtraoficialDocumento, estatusDocumento, fechaCortaDocumento, fechaLargaDocumento, gradoDocumento,
  observacionMateria, prepararHistorial, tipoPeriodoDocumento, type ExpedienteDocumento,
} from './dominio';
import { crearPdfHistorialDgp } from './pdfDgp';
import { referenciaExpedicion, type VerificacionPdf } from './verificacion';

export type VarianteHistorial = 'alumno' | 'dgp';
export interface DatosEmision { fecha: string; folio: string; ciudad: string; verificacion?: VerificacionPdf; firmante?: FirmanteEscolar }
type Par = [string, string];
const MARGEN = 15;
const AZUL = '#182c53';
const GRIS = '#526078';
const REGLA = '#b1bdca';

async function imagen(url: string) {
  const respuesta = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!respuesta.ok) throw new Error('No se pudo cargar el escudo institucional.');
  return new Uint8Array(await respuesta.arrayBuffer());
}

async function escudoInstitucional(pdf: jsPDF, config: AppConfig) {
  const url = config.constanciaParams?.customLogoUrl || config.logoUrl;
  if (url) {
    try {
      const datos = await imagen(url);
      pdf.getImageProperties(datos);
      return datos;
    } catch {
      // El escudo institucional local también está disponible sin acceso al archivo configurado.
    }
  }
  return imagen(escudoCuom);
}

function logo(pdf: jsPDF, datos: Uint8Array, x: number, y: number) {
  const { width, height } = pdf.getImageProperties(datos);
  const escala = Math.min(19 / width, 20 / height);
  pdf.addImage(datos, x + (19 - width * escala) / 2, y, width * escala, height * escala);
}

function encabezado(pdf: jsPDF, config: AppConfig, titulo: string, escudo?: Uint8Array) {
  const ancho = pdf.internal.pageSize.getWidth();
  if (escudo) logo(pdf, escudo, MARGEN, 13);
  const nombre = config.constanciaParams?.headerInstName || 'Centro Universitario Oriente de México';
  pdf.setTextColor(AZUL).setFont('times', 'bold').setFontSize(16);
  const nombreLineas = pdf.splitTextToSize(nombre, ancho - 82);
  pdf.text(nombreLineas, ancho / 2, 19, { align: 'center' });
  let y = 24 + nombreLineas.length * 4;
  pdf.setFont('helvetica', 'normal').setFontSize(7.4).setTextColor(GRIS);
  const datos = [config.constanciaParams?.headerAddress, config.constanciaParams?.headerRfc, config.constanciaParams?.headerPhones];
  for (const dato of datos.filter(Boolean)) {
    const lineas = pdf.splitTextToSize(dato!, ancho - 78);
    pdf.text(lineas, ancho / 2, y, { align: 'center' });
    y += lineas.length * 3.25 + 0.6;
  }
  pdf.setDrawColor(AZUL).setLineWidth(0.45).line(MARGEN, y + 2, ancho - MARGEN, y + 2);
  pdf.setLineWidth(0.18).line(MARGEN, y + 3.1, ancho - MARGEN, y + 3.1);
  if (!titulo) return y + 11;
  pdf.setFont('times', 'bold').setFontSize(15).setTextColor(AZUL);
  pdf.text(titulo.toLocaleUpperCase('es'), ancho / 2, y + 12, { align: 'center' });
  return y + 17;
}

function pie(pdf: jsPDF) {
  const total = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= total; pagina++) {
    pdf.setPage(pagina);
    pdf.setTextColor(GRIS).setFont('helvetica', 'normal').setFontSize(8);
    pdf.text(`Página ${pagina} de ${total}`, pdf.internal.pageSize.getWidth() - MARGEN,
      pdf.internal.pageSize.getHeight() - 9, { align: 'right' });
  }
}

function firma(pdf: jsPDF, firmante: FirmanteEscolar | undefined, y: number, verificacion?: VerificacionPdf) {
  if (!firmante) throw new Error('Selecciona un firmante autorizado.');
  const nombre = pdf.setFont('times', 'bold').setFontSize(11).splitTextToSize(firmante.nombre, 79) as string[];
  const yCargo = 30.5 + (nombre.length - 1) * pdf.getLineHeight() / pdf.internal.scaleFactor;
  const cargo = pdf.setFont('helvetica', 'normal').setFontSize(8).splitTextToSize(firmante.cargo, 79) as string[];
  const alto = Math.max(44, yCargo + cargo.length * pdf.getLineHeight() / pdf.internal.scaleFactor);
  if (y + alto > pdf.internal.pageSize.getHeight() - 16) {
    pdf.addPage();
    y = 21;
  }
  const centro = pdf.internal.pageSize.getWidth() / 2;
  pdf.setFont('times', 'bold').setFontSize(11).setTextColor(AZUL);
  pdf.text('ATENTAMENTE', centro, y, { align: 'center' });
  pdf.setDrawColor(REGLA).setLineWidth(0.25).line(centro - 38, y + 19, centro + 38, y + 19);
  pdf.text(nombre, centro, y + 24, { align: 'center' });
  pdf.setFont('helvetica', 'normal').setFontSize(8);
  pdf.text(cargo, centro, y + yCargo, { align: 'center' });
  pdf.setDrawColor(REGLA).roundedRect(centro + 52, y + 1, 28, 28, 1, 1);
  pdf.setFontSize(6.5).setTextColor(GRIS);
  pdf.text('SELLO INSTITUCIONAL', centro + 66, y + 33, { align: 'center' });
  if (verificacion) {
    const x = MARGEN + 4;
    dibujarQrPdf(pdf, verificacion.url, x, y + 1, 27);
    pdf.setFont('helvetica', 'normal').setFontSize(7).setTextColor(AZUL);
    pdf.text(['Folio de verificación', referenciaExpedicion(verificacion.codigo)], x + 13.5, y + 31, { align: 'center' });
  }
}

function ficha(pdf: jsPDF, filas: readonly Par[][], y: number) {
  const ancho = pdf.internal.pageSize.getWidth() - MARGEN * 2;
  autoTable(pdf, {
    startY: y, margin: { left: MARGEN, right: MARGEN },
    theme: 'plain',
    styles: {
      textColor: '#202630', fontSize: 9.2, cellPadding: 1.7,
      lineColor: '#d8dfe8', lineWidth: { bottom: 0.16 },
    },
    columnStyles: { 0: { cellWidth: ancho / 2 }, 1: { cellWidth: ancho / 2 } },
    body: filas.map(fila => fila.length === 1
      ? [{ content: fila[0].join('   '), colSpan: 2 }]
      : fila.map(par => par[0] ? par.join('   ') : '')),
  });
  return (pdf as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

function numeroEnLetra(nota: string) {
  const unidades = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];
  const [entero, decimal = '00'] = nota.split('.');
  const fraccion = Number(decimal.padEnd(2, '0'));
  const primeras = ['once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve'];
  const veinte = ['veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  const decenas = ['', 'diez', 'veinte', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  const resto = fraccion % 10;
  const letras = fraccion <= 10 ? unidades[fraccion] : fraccion < 20 ? primeras[fraccion - 11]
    : fraccion > 20 && fraccion < 30 ? veinte[fraccion - 21]
      : decenas[Math.floor(fraccion / 10)] + (resto ? ` y ${unidades[resto]}` : '');
  return unidades[Number(entero)] + (fraccion ? ` punto ${letras}` : '');
}

export async function crearPdfHistorial(expediente: ExpedienteDocumento, variante: VarianteHistorial,
  config: AppConfig, emision: DatosEmision) {
  if (variante === 'dgp') return crearPdfHistorialDgp(expediente, config, emision);
  const { alumno, programa } = expediente;
  const plan = programa.plan;
  const { filas, creditos, promedio } = prepararHistorial(expediente);
  if (!filas.length) throw new Error('El programa aún no tiene calificaciones finales.');
  const pdf = new jsPDF({ unit: 'mm', format: 'letter', compress: true, putOnlyUsedFonts: true });
  const escudo = await escudoInstitucional(pdf, config);
  pdf.setProperties({ title: 'Historial académico', creator: 'Control Escolar CUOM' });
  const ancho = pdf.internal.pageSize.getWidth();
  const entidad = config.nombreEntidadUniversidad || emision.ciudad;
  const estatus = estatusDocumento(programa);
  const ultima = expediente.inscripciones[0];
  const grado = gradoDocumento(ultima?.grado || (programa.es_vigente ? alumno.grado_actual || '' : ''), plan.tipo_periodo);
  const periodo = tipoPeriodoDocumento(plan.tipo_periodo);
  const fichaAlumno: Par[][] = [
    [['Lugar y fecha', `${emision.ciudad}, ${fechaCortaDocumento(emision.fecha)}`], ['Folio', emision.folio || '—']],
    [['Alumno', alumno.nombre_completo || '']],
    [['Matrícula', alumno.matricula || '—'], ['CURP', alumno.curp || '—']],
    [['Nivel de estudios', plan.carrera.nivel_educativo || '—'], ['Estatus', estatus || '—']],
    [['Programa', plan.carrera.nombre]],
    [['Clave de carrera', plan.carrera.clave || '—'], ['Clave de plan', plan.clave_legado || '—']],
    [['Número RVOE', plan.rvoe || '—'], ['Fecha RVOE', fechaCortaDocumento(plan.fecha_rvoe) || '—']],
    [[estatus === 'ACTIVO' ? `${periodo[0].toUpperCase()}${periodo.slice(1)} que cursa` : 'Último grado cursado', grado || '—'],
      ['Entidad federativa', entidad]],
  ];
  let y = ficha(pdf, fichaAlumno, encabezado(pdf, config, 'Historial académico', escudo)) + 5;
  const cuerpo: RowInput[] = [];
  const bandas = new Map<number, string>();
  let bloqueAnterior: number | null | undefined;
  for (const fila of filas) {
    const materia = fila.asignaturas;
    if (materia.numero_periodo !== bloqueAnterior) {
      bloqueAnterior = materia.numero_periodo;
      bandas.set(cuerpo.length, bloqueAnterior ? `${periodo.toUpperCase()} ${bloqueAnterior}` : 'PERIODO SIN IDENTIFICAR');
    }
    const nota = fila.calificacion_final;
    const valor = nota === -555 ? 'NP' : nota === 10 ? '10' : nota!.toFixed(2);
    const tipo = esExtraoficialDocumento(materia) ? 'Extraoficial*' : materia.clasificacion_nombre || '—';
    const creditosMateria = formatearCreditos(materia.creditos);
    const ciclo = cicloMateria(fila);
    const observacion = observacionMateria(fila);
    cuerpo.push([materia.clave_legado || '—', materia.nombre, ciclo ? ciclo.replace('-', '/') : '—', tipo,
      creditosMateria, nota === -555 ? 'NP' : `${valor} - ${numeroEnLetra(valor)}`, observacion]);
  }
  const columnas = [16, 56, 18, 20, 13, 30, 32.9];
  autoTable(pdf, {
    startY: y,
    margin: { left: MARGEN, right: MARGEN, top: 26, bottom: 18 },
    showHead: 'everyPage', rowPageBreak: 'avoid', theme: 'plain',
    head: [['Clave', 'Asignatura', 'Ciclo', 'Tipo', 'Créd.', 'Calificación', 'Observaciones']],
    body: cuerpo,
    styles: { fontSize: 8.5, textColor: '#202630', cellPadding: 1.5,
      lineColor: '#dce3eb', lineWidth: { bottom: 0.17 }, valign: 'middle' },
    headStyles: { fillColor: AZUL, textColor: '#ffffff', fontSize: 8.5, halign: 'left' },
    columnStyles: Object.fromEntries(columnas.map((cellWidth, i) => [i, { cellWidth, halign: [2, 4].includes(i) ? 'center' : 'left' }])),
    didParseCell: ({ section, row, cell }) => {
      if (section === 'body' && bandas.has(row.index)) cell.styles.cellPadding = { top: 6.8, right: 1.5, bottom: 1.5, left: 1.5 };
    },
    didDrawCell: ({ section, row, cell, column }) => {
      const banda = bandas.get(row.index);
      if (section !== 'body' || !banda || column.index !== columnas.length - 1) return;
      // La banda forma parte de la primera fila del periodo y viaja con ella al paginar.
      pdf.setFillColor('#eaf0f8').rect(MARGEN, cell.y, ancho - 2 * MARGEN, 5.3, 'F');
      pdf.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(AZUL);
      pdf.text(banda, MARGEN + 1.5, cell.y + 3.65);
    },
    willDrawPage: ({ pageNumber }) => {
      if (pageNumber === 1) return;
      pdf.setFont('helvetica', 'bold').setFontSize(10).setTextColor(AZUL).text('Historial académico', MARGEN, 15);
      pdf.setFont('helvetica', 'normal').setFontSize(8.5);
      pdf.text(pdf.splitTextToSize(`${alumno.nombre_completo} / ${alumno.matricula || ''}`, ancho - 2 * MARGEN), MARGEN, 20);
    },
  });
  y = (pdf as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  if (y + 82 > pdf.internal.pageSize.getHeight() - 15) {
    pdf.addPage();
    y = encabezado(pdf, config, 'Historial académico', escudo);
  }
    const total = (plan.total_asignaturas ?? 0) > 0 ? ` de ${plan.total_asignaturas}` : '';
    const totalCred = plan.creditos_obligatorios ?? 0;
    y = ficha(pdf, [
      [['Asignaturas amparadas', `${filas.length}${total}`], ['Créditos cubiertos',
        totalCred > 0 && creditos !== null
          ? `${formatearCreditos(creditos)} de ${formatearCreditos(totalCred)} (${(creditos / totalCred * 100).toFixed(1)} %)`
          : formatearCreditos(creditos)]],
      [['Promedio general', promedio || '—'], ['Promedio con letra', promedio ? numeroEnLetra(promedio) : '—']],
    ], y) + 6;
    pdf.setFont('helvetica', 'normal').setFontSize(8.6).setTextColor(GRIS);
    const nota = pdf.splitTextToSize(`El presente historial ampara ${filas.length} asignaturas cursadas y tiene carácter informativo. Se expide a petición de la persona interesada.\n* Las asignaturas extraoficiales, como Inglés, se excluyen del promedio.`, ancho - 2 * MARGEN);
    pdf.text(nota, MARGEN, y);
    firma(pdf, emision.firmante, y + 5 + nota.length * 3.5, emision.verificacion);
  pie(pdf);
  return pdf;
}

export async function crearPdfConstancia(titulo: string, parrafos: string[], config: AppConfig, emision: DatosEmision) {
  const pdf = new jsPDF({ unit: 'mm', format: 'letter', compress: true, putOnlyUsedFonts: true });
  const escudo = await escudoInstitucional(pdf, config);
  pdf.setProperties({ title: titulo, creator: 'Control Escolar CUOM' });
  const ancho = pdf.internal.pageSize.getWidth();
  let y = encabezado(pdf, config, '', escudo);
  pdf.setFont('times', 'bold').setFontSize(10).setTextColor(AZUL);
  pdf.text(`${emision.ciudad.toUpperCase()}, A ${fechaLargaDocumento(emision.fecha).toUpperCase()}`, MARGEN, y);
  if (emision.folio) pdf.text(`N.º DE FOLIO: ${emision.folio}`, ancho - MARGEN, y, { align: 'right' });
  pdf.setFontSize(12).text(`ASUNTO: ${titulo.toLocaleUpperCase('es')}`, ancho - MARGEN, y + 11, { align: 'right' });
  pdf.setFontSize(11).text(['A QUIEN CORRESPONDA', 'P R E S E N T E'], MARGEN, y + 26);
  y += 43;
  const maximo = pdf.internal.pageSize.getHeight() - 21;
  const despedida = 'Agradeciendo de antemano la atención que sirva prestar a la presente, le reitero la seguridad de mi atenta y distinguida consideración y respeto.';
  const parrafo = (texto: string) => {
    pdf.setFont('times', 'normal').setFontSize(12).setTextColor('#202630');
    const lineas = pdf.splitTextToSize(texto, ancho - MARGEN * 2);
    pdf.text(lineas, MARGEN, y, { lineHeightFactor: 1.32 });
    y += lineas.length * 5.65 + 2.6;
  };
  for (const texto of parrafos) {
    pdf.setFont('times', 'normal').setFontSize(12);
    const cantidad = pdf.splitTextToSize(texto, ancho - MARGEN * 2).length;
    if (y + cantidad * 5.65 + 3 > maximo) {
      pdf.addPage();
      y = encabezado(pdf, config, titulo, escudo) + 5;
    }
    parrafo(texto);
  }
  if (y + 55 > maximo) {
    pdf.addPage();
    y = encabezado(pdf, config, titulo, escudo) + 5;
  }
  parrafo(despedida);
  firma(pdf, emision.firmante, y + 3, emision.verificacion);
  pie(pdf);
  return pdf;
}
