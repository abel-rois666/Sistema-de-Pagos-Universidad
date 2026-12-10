import { jsPDF } from 'jspdf';
import { dibujarQrPdf } from '../../lib/pdfQr';
import escudoUrl from './assets/escudo-cuom.jpg';
import selloUrl from './assets/sello-cuom.png';
import marcaTituloUrl from './assets/marca-titulo.png';
import marcaDiagonalUrl from './assets/marca-titulo-diagonal.png';
import marcaActaUrl from './assets/marca-acta.png';
import type { AlumnoPrograma, FichaTitulacion } from '../../types';
import { INSTITUCION_TITULACION, datosProgramaDocumento, datosRegistroActa, nombreAlumnoDocumento,
  type AlumnoDocumento, type DatosActaImpresion, type TipoDocumentoTitulacion, type VersionDocumentoTitulacion } from './dominio';
import { MARCO_ACTA, MARCO_TITULO } from './fotografia';
import { cargarFuentesTitulo, FUENTE_ENCABEZADO_TITULO, FUENTE_NEGRITA_TITULO, FUENTE_TEXTO_TITULO,
  registrarFuentesTitulo, type FuentesTitulo } from './fuentesTitulo';
import { esFechaDocumento, urlConsultaTituloSiged, type XmlTituloCargado } from './xmlTitulo';

export const PAGINA_TITULO: [number, number] = [215.9, 355.6];
export const PAGINA_ACTA: [number, number] = [215.9, 279.4];
const AZUL = '#101c51';
const TINTA = '#171717';
const VACIO = 'Pendiente';
const MEDIDA_PUNTO = 25.4 / 72;
const OPT_FECHA: Intl.DateTimeFormatOptions = { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' };
const MES_ACTA = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', month: 'long' });

export interface EntradaPdf {
  tipo: TipoDocumentoTitulacion;
  version: VersionDocumentoTitulacion;
  alumno: AlumnoDocumento;
  programa: AlumnoPrograma;
  ficha: FichaTitulacion;
  xml: XmlTituloCargado | null;
  acta: DatosActaImpresion;
  foto?: string;
  borrador: boolean;
}

const GRAFICOS = { escudo: escudoUrl, sello: selloUrl, marcaTitulo: marcaTituloUrl, marcaDiagonal: marcaDiagonalUrl, marcaActa: marcaActaUrl };
type ImagenesInstitucionales = Record<keyof typeof GRAFICOS, string>;
type RecursosDocumento = { imagenes: ImagenesInstitucionales; fuentes: FuentesTitulo };

function fechaEnTexto(fecha?: string | null): string {
  return fecha && esFechaDocumento(fecha.slice(0, 10))
    ? new Intl.DateTimeFormat('es-MX', OPT_FECHA).format(new Date(fecha.slice(0, 10) + 'T00:00:00Z')) : VACIO;
}

function fechaActoLicenciatura(fecha: string): string {
  if (!esFechaDocumento(fecha)) return VACIO;
  const dia = new Date(fecha + 'T00:00:00Z');
  return `${dia.getUTCDate()} del mes de ${MES_ACTA.format(dia).toUpperCase()} de ${dia.getUTCFullYear()}`;
}

function cerrarOracion(texto: string): string {
  return /[.!?]$/.test(texto) ? texto : texto + '.';
}

type Estilo = {
  fuente?: 'times' | 'helvetica' | typeof FUENTE_ENCABEZADO_TITULO | typeof FUENTE_TEXTO_TITULO | typeof FUENTE_NEGRITA_TITULO;
  modo?: 'normal' | 'bold'; tamaño?: number; minimo?: number;
  alinear?: 'center' | 'left' | 'justify'; color?: string; subrayar?: boolean; interlineado?: number;
};

function imprimirLineas(pdf: jsPDF, lineas: string[], x: number, y: number, ancho: number,
  alinear: NonNullable<Estilo['alinear']>, interlineado: number, subrayar = false) {
  pdf.text(lineas, x, y, { align: alinear, baseline: 'top', lineHeightFactor: interlineado, maxWidth: ancho });
  if (!subrayar) return;
  const paso = pdf.getFontSize() * MEDIDA_PUNTO * interlineado;
  pdf.setDrawColor(TINTA).setLineWidth(0.2);
  lineas.forEach((linea, i) => {
    const longitud = pdf.getTextWidth(linea), inicio = alinear === 'center' ? x - longitud / 2 : x;
    const base = y + i * paso + pdf.getFontSize() * MEDIDA_PUNTO * .84;
    pdf.line(inicio, base, inicio + longitud, base);
  });
}

function bloque(pdf: jsPDF, texto: string, x: number, y: number, ancho: number, alto: number, estilo: Estilo = {}) {
  const { fuente = 'times', modo = 'normal', tamaño = 12, minimo = 9, alinear = 'left',
    color = TINTA, subrayar = false, interlineado = 1.2 } = estilo;
  pdf.setFont(fuente, modo).setTextColor(color);
  for (let puntos = tamaño; puntos >= minimo; puntos -= .5) {
    pdf.setFontSize(puntos);
    const lineas: string[] = pdf.splitTextToSize(texto, ancho);
    if (lineas.length * puntos * MEDIDA_PUNTO * interlineado > alto) continue;
    imprimirLineas(pdf, lineas, x, y, ancho, alinear, interlineado, subrayar);
    return;
  }
  throw new Error('El texto rebasa el espacio de la plantilla. Revisa su longitud.');
}

type TramoTitulo = { texto: string; negrita?: boolean };

function bloqueTituloConNegritas(pdf: jsPDF, tramos: TramoTitulo[], x: number, y: number, ancho: number, alto: number,
  alinear: 'left' | 'center') {
  const palabras: { separador: string; tramos: TramoTitulo[] }[] = [];
  let separador = '';
  for (const tramo of tramos) {
    for (const texto of tramo.texto.match(/\s+|\S+/g) ?? []) {
      if (/^\s/.test(texto)) { separador += texto; continue; }
      if (!palabras.length || separador) palabras.push({ separador, tramos: [] });
      palabras[palabras.length - 1].tramos.push({ texto, negrita: tramo.negrita });
      separador = '';
    }
  }
  const fuente = (negrita?: boolean) => pdf.setFont(negrita ? FUENTE_NEGRITA_TITULO : FUENTE_TEXTO_TITULO, negrita ? 'bold' : 'normal');
  pdf.setTextColor(TINTA);
  for (let puntos = 14; puntos >= 11; puntos -= .5) {
    pdf.setFontSize(puntos);
    const paso = puntos * MEDIDA_PUNTO * 1.2;
    const lineas: { ancho: number; tramos: (TramoTitulo & { ancho: number })[] }[] = [];
    let linea = { ancho: 0, tramos: [] } as (typeof lineas)[number];
    for (const palabra of palabras) {
      const piezas = palabra.tramos.map(tramo => ({ ...tramo, ancho: fuente(tramo.negrita).getTextWidth(tramo.texto) }));
      const anchoPalabra = piezas.reduce((total, pieza) => total + pieza.ancho, 0);
      const espacio = fuente().getTextWidth(palabra.separador);
      if (linea.tramos.length && linea.ancho + espacio + anchoPalabra > ancho) {
        lineas.push(linea);
        linea = { ancho: 0, tramos: [] };
      }
      if (linea.tramos.length && espacio) linea.tramos.push({ texto: '', ancho: espacio });
      linea.ancho += anchoPalabra + (linea.tramos.length ? espacio : 0);
      linea.tramos.push(...piezas);
    }
    if (linea.tramos.length) lineas.push(linea);
    if (lineas.length * paso > alto || lineas.some(linea => linea.ancho > ancho)) continue;
    lineas.forEach((linea, i) => {
      let izquierda = alinear === 'center' ? x - linea.ancho / 2 : x;
      for (const tramo of linea.tramos) {
        if (tramo.texto) fuente(tramo.negrita).text(tramo.texto, izquierda, y + i * paso, { baseline: 'top' });
        izquierda += tramo.ancho;
      }
    });
    return;
  }
  throw new Error('El texto rebasa el espacio de la plantilla. Revisa su longitud.');
}

function nombreEntidadExpedicion(entidad: string) {
  const conectores = ['de', 'del', 'el', 'la', 'los', 'las', 'y'];
  return entidad.toLocaleLowerCase('es-MX').trim().split(/\s+/).map((palabra, i) =>
    i > 0 && conectores.includes(palabra) ? palabra : palabra.replace(/^\p{L}/u, inicial => inicial.toLocaleUpperCase('es-MX')),
  ).join(' ');
}

function grafico(pdf: jsPDF, datos: string, x: number, y: number, ancho: number, alto: number) {
  const { width, height } = pdf.getImageProperties(datos);
  const escala = Math.min(ancho / width, alto / height);
  const w = width * escala, h = height * escala;
  pdf.addImage(datos, x + (ancho - w) / 2, y + (alto - h) / 2, w, h);
}

function marcoFoto(pdf: jsPDF, version: VersionDocumentoTitulacion, imagen: string | undefined,
  x: number, y: number, marco: typeof MARCO_TITULO) {
  const centroX = x + marco.ancho / 2, centroY = y + marco.alto / 2;
  const elipse = () => pdf.ellipse(centroX, centroY, marco.ancho / 2, marco.alto / 2, null);
  if (version === 'impresion') {
    pdf.setDrawColor(TINTA).setLineWidth(.23);
    elipse().stroke();
    return false;
  }
  if (imagen) {
    pdf.saveGraphicsState();
    elipse().clip().discardPath();
    pdf.addImage(imagen, 'JPEG', x, y, marco.ancho, marco.alto);
    pdf.restoreGraphicsState();
    pdf.setDrawColor(TINTA).setLineWidth(.23);
    elipse().stroke();
    return true;
  }
  pdf.setFillColor('#cccccc').ellipse(centroX, centroY, marco.ancho / 2, marco.alto / 2, 'F');
  bloque(pdf, 'FOTOGRAFÍA\nDEL ALUMNO\nTAMAÑO TÍTULO', centroX, centroY - 5.6, marco.ancho - 5, 15,
    { alinear: 'center', fuente: 'helvetica', modo: 'bold', tamaño: 8, minimo: 7, color: '#333333', interlineado: 1.1 });
  return false;
}

function firmaActa(pdf: jsPDF, nombre: string, cargo: string, x: number, y: number, ancho: number, vistoBueno = false) {
  const centro = x + ancho / 2;
  if (vistoBueno) bloque(pdf, 'Vo. Bo.', centro, y, ancho, 5, { alinear: 'center', modo: 'bold', tamaño: 10 });
  const cargoImpreso = vistoBueno && /^rectora?$/i.test(cargo)
    ? cargo.charAt(0).toUpperCase() + cargo.slice(1).toLowerCase() : (cargo || VACIO).toUpperCase();
  bloque(pdf, cargoImpreso, centro, y + (vistoBueno ? 5 : 0), ancho, 8,
    { alinear: 'center', modo: 'bold', tamaño: 9 });
  pdf.setDrawColor(TINTA).setLineWidth(.22).line(x, y + 21, x + ancho, y + 21);
  bloque(pdf, (nombre || VACIO).toUpperCase(), centro, y + 22.2, ancho, 11,
    { alinear: 'center', modo: 'bold', tamaño: 9, minimo: 8 });
}

function marcaBorrador(pdf: jsPDF) {
  pdf.setFont('helvetica', 'bold').setFontSize(30).setTextColor('#c2c5ce');
  pdf.text('BORRADOR', pdf.internal.pageSize.getWidth() / 2, pdf.internal.pageSize.getHeight() / 2, { angle: 35, align: 'center' });
}

function qrSiged(pdf: jsPDF, folioDigital: string, x: number, y: number, lado: number) {
  dibujarQrPdf(pdf, urlConsultaTituloSiged(folioDigital), x, y, lado);
}

function dibujarTitulo(pdf: jsPDF, e: EntradaPdf, imagenes: ImagenesInstitucionales) {
  if (!e.xml) throw new Error('Adjunta el XML autenticado para ver el título o diploma.');
  const { datos: xml, texto } = e.xml;
  const registro = datosRegistroActa(e.ficha), programa = datosProgramaDocumento(e.programa);
  const especialidad = programa.nivel === 'ESPECIALIDAD';
  const centro = 116, centroDatos = 135;
  const centrado = { alinear: 'center' as const };
  const encabezado = { ...centrado, fuente: FUENTE_ENCABEZADO_TITULO, modo: 'bold' } as const;
  const cuerpo = { ...centrado, fuente: FUENTE_TEXTO_TITULO } as const;
  pdf.setFillColor('#08b9e8').setDrawColor('#1a3159').setLineWidth(.3).rect(4.6, .2, 2.6, 354.1, 'FD');
  grafico(pdf, imagenes.marcaDiagonal, 87, 84, 221, 221);
  grafico(pdf, imagenes.escudo, centro - 30.5, 1, 61, 61);
  bloque(pdf, 'CENTRO UNIVERSITARIO\nORIENTE DE MÉXICO', centro, 62, 180, 29,
    { ...encabezado, tamaño: 34, minimo: 25, color: '#002060', interlineado: 1.17 });

  if (marcoFoto(pdf, e.version, e.foto, 10.5, 98, MARCO_TITULO))
    grafico(pdf, imagenes.sello, 16.75, 161.5, 53, 53);
  bloque(pdf, 'Otorga a', centroDatos, 104, 105, 12, { ...cuerpo, tamaño: 24, minimo: 17 });
  bloque(pdf, [xml.nombres, xml.apellidos].filter(Boolean).join('\n').toUpperCase() || xml.nombre.toUpperCase(), centroDatos, 120, 119, 25,
    { ...encabezado, tamaño: 24, minimo: 13, interlineado: 1.18 });
  bloque(pdf, especialidad ? 'El Diploma de' : 'El Título de', centroDatos, 149, 116, 13, { ...cuerpo, tamaño: 24 });
  bloque(pdf, xml.carrera.toUpperCase(), centroDatos, 166, 121, 36,
    { ...encabezado, tamaño: 22, minimo: 14, interlineado: 1.18 });
  bloqueTituloConNegritas(pdf, [
    { texto: 'Con Reconocimiento de Validez Oficial de Estudios de la Secretaría de Educación Pública, según Acuerdo No. ' },
    { texto: xml.rvoe, negrita: true },
    { texto: ', en virtud de que demostró cumplir con los estudios correspondientes y aprobó conforme a la modalidad' },
  ], centro, 215, 173, 22, 'center');
  bloque(pdf, (e.ficha.modalidad || xml.modalidad).toUpperCase(), centro, 237.5, 172, 11,
    { ...cuerpo, fuente: FUENTE_NEGRITA_TITULO, modo: 'bold', tamaño: 14, subrayar: true });
  bloque(pdf, 'el día ' + fechaEnTexto(registro.esExamen ? xml.fechaExamen : xml.fechaExencion) + '.',
    centro, 248, 165, 10, { ...cuerpo, tamaño: 14 });
  const expedicion = nombreEntidadExpedicion(xml.entidadExpedicion) + ', a ' + fechaEnTexto(xml.fechaExpedicion);
  bloque(pdf, expedicion, centro, 262, 176, 11, { ...cuerpo, tamaño: 14, subrayar: true });
  if (!e.borrador) qrSiged(pdf, xml.folioDigital, centro - 25, 274.5, 50);
  bloque(pdf, 'Folio digital: ' + xml.folioDigital, centro, 326, 170, 10, { ...cuerpo, tamaño: 8, minimo: 7 });
  if (e.borrador) marcaBorrador(pdf);

  pdf.addPage(PAGINA_TITULO, 'portrait');
  grafico(pdf, imagenes.marcaTitulo, 5, 224, 208, 211);
  bloque(pdf, 'El presente ' + (especialidad ? 'diploma' : 'título') + ' quedó registrado en el', 13.5, 10.5, 184, 8,
    { fuente: FUENTE_TEXTO_TITULO, tamaño: 14 });
  bloqueTituloConNegritas(pdf, [
    { texto: 'Libro No. ' }, { texto: registro.libro || VACIO, negrita: Boolean(registro.libro) },
    { texto: '     Foja No. ' }, { texto: registro.foja || VACIO, negrita: Boolean(registro.foja) },
  ], 13.5, 17.5, 184, 8, 'left');
  bloque(pdf, expedicion, 13.5, 24.5, 184, 8, { fuente: FUENTE_TEXTO_TITULO, tamaño: 14 });
  try {
    bloque(pdf, texto.trim().replace(/\r\n?/g, '\n'), 11.5, 35.5, 193, 300,
      { fuente: FUENTE_TEXTO_TITULO, tamaño: 7.5, minimo: 5.5, interlineado: 1.13 });
  } catch {
    throw new Error('El XML no cabe completo en el reverso en oficio a un tamaño legible.');
  }
  if (e.borrador) marcaBorrador(pdf);
}

interface ParrafoActa { texto: string; alinear?: 'center' | 'justify'; subrayar?: boolean; espacio?: number }

function textoActa(pdf: jsPDF, parrafos: ParrafoActa[], x: number, y: number, ancho: number, alto: number) {
  pdf.setFont('times', 'bold').setTextColor(TINTA);
  const interlineado = 1.18;
  for (let puntos = 11.5; puntos >= 9.5; puntos -= .5) {
    pdf.setFontSize(puntos);
    const paso = puntos * MEDIDA_PUNTO * interlineado;
    const partes = parrafos.map(parrafo => ({ ...parrafo, lineas: pdf.splitTextToSize(parrafo.texto, ancho) as string[] }));
    const altura = partes.reduce((total, parte) => total + parte.lineas.length * paso + (parte.espacio || 0), 0);
    if (altura > alto) continue;
    let posicion = y;
    for (const parte of partes) {
      const alinear = parte.alinear || 'justify';
      imprimirLineas(pdf, parte.lineas, alinear === 'center' ? x + ancho / 2 : x, posicion, ancho, alinear, interlineado, parte.subrayar);
      posicion += parte.lineas.length * paso + (parte.espacio || 0);
    }
    return;
  }
  throw new Error('El texto del acta rebasa el espacio de la plantilla. Revisa el fundamento, el tema o el resultado.');
}

function parrafosActa(e: EntradaPdf): ParrafoActa[] {
  const programa = datosProgramaDocumento(e.programa), r = datosRegistroActa(e.ficha), a = e.acta;
  const nombre = nombreAlumnoDocumento(e.alumno).toUpperCase();
  const tipo = programa.nivel === 'ESPECIALIDAD' ? 'diploma' : 'título';
  const inicio = 'En ' + (a.lugar.trim() || VACIO) + ', a las ' + (a.hora || VACIO) + ' horas del día ';
  const acuerdo = 'Con reconocimiento de validez oficial de la S.E.P., según Acuerdo No. ' + (programa.rvoe || VACIO) +
    ', de fecha ' + fechaEnTexto(programa.fechaRvoe) + ',';
  const fundamento = (a.fundamento.trim() || VACIO).replace(/[.]$/, '');
  const materia = (programa.nombre || VACIO).toUpperCase();
  const modalidad = (e.ficha.modalidad || VACIO).toUpperCase();
  if (r.esExamen) return [
    { texto: inicio + fechaEnTexto(r.fecha) + ', se reunieron los miembros del jurado integrado por:' },
    ...[a.presidente, a.vocal, a.secretario].map(persona => ({ texto: (persona.trim() || VACIO).toUpperCase(), alinear: 'center' as const, subrayar: true })),
    { texto: 'Bajo la presidencia del primero y con carácter de secretario el último, se procedió a efectuar la evaluación de ' + modalidad + ' para obtener el ' + tipo + ' de:' },
    { texto: materia, alinear: 'center', subrayar: true },
    { texto: acuerdo + ' que sustenta:' },
    { texto: nombre, alinear: 'center', subrayar: true },
    { texto: cerrarOracion('Tema presentado: ' + (a.tema.trim() || VACIO)) },
    { texto: cerrarOracion('Fundamento normativo: ' + fundamento) },
    { texto: cerrarOracion('Los miembros del jurado examinaron a la persona sustentante y, después de deliberar, resolvieron declararla ' + (a.resultado.trim() || VACIO)), espacio: 2 },
    { texto: 'La presidencia del jurado dio a conocer el resultado y procedió a tomar la protesta de ley.' },
  ];
  if (programa.nivel === 'LICENCIATURA') return [
    { texto: `${inicio}${fechaActoLicenciatura(r.fecha)}, de conformidad con el ${fundamento.toUpperCase()} establecido en el reglamento institucional vigente, se procede a expedir la presente acta para obtener el título de:`, espacio: 3 },
    { texto: materia, alinear: 'center', subrayar: true, espacio: 2 },
    { texto: `Con Reconocimiento de Validez Oficial de la S.E.P., según acuerdo No. ${programa.rvoe || VACIO} de fecha ${fechaEnTexto(programa.fechaRvoe)},` },
    { texto: 'a favor de:', alinear: 'center' },
    { texto: nombre, alinear: 'center', subrayar: true, espacio: 3 },
    { texto: `Quien demostró cumplir con los estudios correspondientes y aprobó conforme a ${modalidad}.`, espacio: 4 },
    { texto: 'En virtud de lo anterior se procedió a tomar la protesta de ley.' },
  ];
  return [
    { texto: inicio + fechaEnTexto(r.fecha) + ', de conformidad con ' + fundamento + ', se expide la presente acta para obtener el ' + tipo + ' de:', espacio: 3 },
    { texto: materia, alinear: 'center', subrayar: true },
    { texto: acuerdo + ' a favor de:' },
    { texto: nombre, alinear: 'center', subrayar: true },
    { texto: 'Quien demostró cumplir con los estudios correspondientes y aprobó conforme a la modalidad:', espacio: 1 },
    { texto: modalidad, subrayar: true, espacio: 4 },
    { texto: 'En virtud de lo anterior, se procedió a tomar la protesta de ley.' },
  ];
}

function dibujarActa(pdf: jsPDF, e: EntradaPdf, imagenes: ImagenesInstitucionales) {
  const programa = datosProgramaDocumento(e.programa), r = datosRegistroActa(e.ficha), a = e.acta;
  const esDiploma = programa.nivel === 'ESPECIALIDAD';
  const titulo = r.esExamen ? esDiploma ? 'Acta de examen' : 'Acta de titulación'
    : 'ACTA DE TITULACIÓN DE ' + (esDiploma ? 'ESPECIALIDAD' : 'LICENCIATURA');
  grafico(pdf, imagenes.marcaActa, 72, 72, 113, 108);
  grafico(pdf, imagenes.escudo, 9, 2.5, 39, 39);
  bloque(pdf, 'Centro Universitario Oriente de México', 124.5, 13.5, 151, 10,
    { alinear: 'center', tamaño: 20, minimo: 16, modo: 'bold' });
  bloque(pdf, titulo, 124.5, 25, 148, 11,
    { alinear: 'center', tamaño: r.esExamen ? 18 : 15.5, minimo: 12, modo: 'bold' });
  pdf.setDrawColor(TINTA).setLineWidth(.5).line(3, 44.1, 200, 44.1);
  pdf.setLineWidth(.18).line(3, 44.7, 200, 44.7);
  marcoFoto(pdf, e.version, e.foto, r.esExamen ? 11 : 15, r.esExamen ? 83 : 78, MARCO_ACTA);
  textoActa(pdf, parrafosActa(e), r.esExamen ? 69 : 67, r.esExamen ? 56.5 : 68, 122.5, r.esExamen ? 104 : 101);
  if (r.esExamen) {
    firmaActa(pdf, a.presidente.trim(), 'Presidente', 74, 165, 52.5);
    firmaActa(pdf, a.secretario.trim(), 'Secretario', 137.5, 165, 52.5);
    firmaActa(pdf, a.vocal.trim(), 'Vocal', 106, 198, 54);
  }
  firmaActa(pdf, a.autoridad.trim(), a.cargoAutoridad.trim(), 99, r.esExamen ? 230 : 222, 69, true);
  bloque(pdf, 'Folio: ' + (r.folio || VACIO) + '    •    Libro: ' + (r.libro || VACIO) + '    •    Foja: ' + (r.foja || VACIO),
    13, 271, 185, 5, { tamaño: 8, minimo: 7 });
  if (e.borrador) marcaBorrador(pdf);
}

export function crearPdfDocumento(e: EntradaPdf, { imagenes, fuentes }: RecursosDocumento): jsPDF {
  if (e.version === 'digital' && !e.foto && !e.borrador)
    throw new Error('Adjunta la fotografía para generar la versión digital.');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: e.tipo === 'titulo' ? PAGINA_TITULO : PAGINA_ACTA, compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({
    title: e.tipo === 'titulo' ? 'Representación gráfica de titulación' : 'Acta de titulación',
    subject: e.version === 'digital' ? 'Versión digital con fotografía' : 'Versión para impresión sin fotografía',
    author: INSTITUCION_TITULACION,
  });
  if (e.tipo === 'titulo') {
    registrarFuentesTitulo(pdf, fuentes);
    dibujarTitulo(pdf, e, imagenes);
  } else dibujarActa(pdf, e, imagenes);
  return pdf;
}

async function cargarGraficosTitulacion(): Promise<ImagenesInstitucionales> {
  const graficos = await Promise.all(Object.entries(GRAFICOS).map(async ([nombre, url]) => {
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error('No se pudieron cargar los gráficos de la plantilla.');
    const archivo = await respuesta.blob();
    const datos = await new Promise<string>((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () => resolve(String(lector.result));
      lector.onerror = () => reject(new Error('No se pudieron cargar los gráficos de la plantilla.'));
      lector.readAsDataURL(archivo);
    });
    return [nombre, datos];
  }));
  return Object.fromEntries(graficos) as ImagenesInstitucionales;
}

export async function cargarRecursosDocumento(tipo: TipoDocumentoTitulacion): Promise<RecursosDocumento> {
  const [imagenes, fuentes] = await Promise.all([
    cargarGraficosTitulacion(),
    tipo === 'titulo' ? cargarFuentesTitulo() : [],
  ]);
  return { imagenes, fuentes };
}
