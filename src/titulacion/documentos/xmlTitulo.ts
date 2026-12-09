export const NAMESPACE_TITULO = 'https://www.siged.sep.gob.mx/titulos/';
const CONSULTA_SIGED = 'https://www.siged.sep.gob.mx/titulos/autenticacion/';
const LIMITE_XML = 1024 * 1024;

export function urlConsultaTituloSiged(folioDigital: string): string {
  return CONSULTA_SIGED + encodeURIComponent(folioDigital);
}

export interface TituloAutenticado {
  folioControl: string;
  folioDigital: string;
  fechaAutenticacion: string;
  numeroCertificadoAutoridad: string;
  institucion: string;
  claveInstitucion: string;
  carrera: string;
  claveCarrera: string;
  rvoe: string;
  nombre: string;
  nombres?: string;
  apellidos?: string;
  curp: string;
  fechaExpedicion: string;
  entidadExpedicion: string;
  idModalidad: string;
  modalidad: string;
  fechaExamen: string;
  fechaExencion: string;
  firmantes: { nombre: string; cargo: string }[];
}

export function esFechaDocumento(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const instante = new Date(fecha + 'T00:00:00Z');
  return !Number.isNaN(instante.getTime()) && instante.toISOString().slice(0, 10) === fecha;
}

export function leerTituloAutenticado(texto: string): TituloAutenticado {
  if (texto.length > LIMITE_XML || /<!DOCTYPE|<!ENTITY/i.test(texto))
    throw new Error('Usa un XML de título de hasta 1 MB, sin declaraciones externas.');
  const raiz = new DOMParser().parseFromString(texto, 'application/xml').documentElement;
  if (raiz.localName !== 'TituloElectronico' || raiz.namespaceURI !== NAMESPACE_TITULO || raiz.getAttribute('version') !== '1.0')
    throw new Error('Selecciona un XML TituloElectronico válido de la versión 1.0.');

  const nodo = (nombre: string) => {
    // El nodo Autenticacion puede venir sin namespace en los XML devueltos por la SEP.
    const coincidencias = [...raiz.children].filter(e => e.localName === nombre &&
      (e.namespaceURI === NAMESPACE_TITULO || (nombre === 'Autenticacion' && e.namespaceURI === null)));
    if (coincidencias.length !== 1) {
      if (nombre === 'Autenticacion') throw new Error(coincidencias.length
        ? 'El XML tiene varios bloques de autenticación de la SEP. Adjunta el archivo autenticado original.'
        : 'El XML carece del bloque de autenticación de la SEP. Adjunta el archivo autenticado que devuelve el MET.');
      throw new Error('El XML debe contener un único bloque ' + nombre + '.');
    }
    return coincidencias[0];
  };
  const valor = (e: Element, clave: string) => e.getAttribute(clave)?.trim() || '';
  const requerido = (e: Element, clave: string, maximo = 250) => {
    const dato = valor(e, clave);
    if (!dato || dato.length > maximo) throw new Error('Revisa el dato ' + clave + ' en el XML.');
    return dato;
  };
  const persona = nodo('Profesionista'), programa = nodo('Carrera'), institucion = nodo('Institucion');
  const expedicion = nodo('Expedicion'), autenticacion = nodo('Autenticacion');
  const responsables = nodo('FirmaResponsables');
  const firmantes = [...responsables.children].filter(e => e.localName === 'FirmaResponsable' && e.namespaceURI === NAMESPACE_TITULO)
    .map(e => ({
      nombre: [valor(e, 'abrTitulo'), requerido(e, 'nombre', 85), requerido(e, 'primerApellido', 70), valor(e, 'segundoApellido')].filter(Boolean).join(' '),
      cargo: requerido(e, 'cargo', 85),
    }));
  if (!firmantes.length || firmantes.length > 2 || firmantes.some(f => f.nombre.length > 170))
    throw new Error('Revisa los firmantes registrados en el XML.');

  requerido(autenticacion, 'selloTitulo', 12000);
  requerido(autenticacion, 'selloAutenticacion', 12000);
  const curp = requerido(persona, 'curp', 18);
  if (!/^[A-Z\d]{18}$/i.test(curp)) throw new Error('La CURP del XML es inválida.');
  const idModalidad = requerido(expedicion, 'idModalidadTitulacion', 2);
  const fechaExamen = valor(expedicion, 'fechaExamenProfesional');
  const fechaExencion = valor(expedicion, 'fechaExencionExamenProfesional');
  const fechaExpedicion = requerido(expedicion, 'fechaExpedicion', 10);
  const fechaAutenticacion = requerido(autenticacion, 'fechaAutenticacion', 40);
  const esExamen = idModalidad === '1';
  const fechaActo = esExamen ? fechaExamen : fechaExencion;
  if (!/^[1-6]$/.test(idModalidad) || !esFechaDocumento(fechaActo) || (esExamen ? fechaExencion : fechaExamen) ||
      !esFechaDocumento(fechaExpedicion) || !esFechaDocumento(fechaAutenticacion.slice(0, 10)) ||
      fechaActo > fechaExpedicion || fechaExpedicion > fechaAutenticacion.slice(0, 10))
    throw new Error('Las fechas o la modalidad del XML son incompatibles. Revisa el archivo autenticado.');

  const nombres = requerido(persona, 'nombre', 75);
  const apellidos = [requerido(persona, 'primerApellido', 55), valor(persona, 'segundoApellido')].filter(Boolean).join(' ');
  const folioDigital = requerido(autenticacion, 'folioDigital', 100);
  if (folioDigital === '.' || folioDigital === '..') throw new Error('Revisa el folio digital en el XML.');
  return {
    folioControl: requerido(raiz, 'folioControl', 70),
    folioDigital,
    fechaAutenticacion,
    numeroCertificadoAutoridad: requerido(autenticacion, 'noCertificadoAutoridad', 40),
    institucion: requerido(institucion, 'nombreInstitucion', 130),
    claveInstitucion: requerido(institucion, 'cveInstitucion', 10),
    carrera: requerido(programa, 'nombreCarrera', 140),
    claveCarrera: requerido(programa, 'cveCarrera', 10),
    rvoe: requerido(programa, 'numeroRvoe', 50),
    nombre: [nombres, apellidos].join(' '),
    nombres,
    apellidos,
    curp,
    fechaExpedicion,
    entidadExpedicion: requerido(expedicion, 'entidadFederativa', 100),
    idModalidad,
    modalidad: requerido(expedicion, 'modalidadTitulacion', 100),
    fechaExamen,
    fechaExencion,
    firmantes,
  };
}

export interface XmlTituloCargado { datos: TituloAutenticado; nombre: string; texto: string }

export async function abrirXmlTitulo(archivo: File): Promise<XmlTituloCargado> {
  if (!/\.xml$/i.test(archivo.name) || !archivo.size || archivo.size > LIMITE_XML)
    throw new Error('Adjunta un archivo XML de hasta 1 MB.');
  const texto = await archivo.text();
  return { datos: leerTituloAutenticado(texto), nombre: archivo.name, texto };
}
