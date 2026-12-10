import type { Alumno, AlumnoPrograma, AppConfig, FichaTitulacion } from '../../types';
import { esModalidadExamen, idModalidadTitulo } from '../modalidad';
import { esFechaDocumento, type TituloAutenticado } from './xmlTitulo';

export const INSTITUCION_TITULACION = 'CENTRO UNIVERSITARIO ORIENTE DE MÉXICO';
export type AlumnoDocumento = Pick<Alumno, 'id' | 'nombres' | 'apellido_paterno' | 'apellido_materno' | 'nombre_completo' | 'curp' | 'matricula'>;
export type TipoDocumentoTitulacion = 'titulo' | 'acta';
export type VersionDocumentoTitulacion = 'digital' | 'impresion';
export interface DatosActaImpresion {
  lugar: string;
  hora: string;
  fundamento: string;
  tema: string;
  resultado: string;
  presidente: string;
  secretario: string;
  vocal: string;
  autoridad: string;
  cargoAutoridad: string;
}

export const FUNDAMENTOS_ACTA = [
  'Artículo 196', 'Artículo 223', 'Artículo 233 (RA)', 'Artículo 235 (ARA)', 'Artículo 237',
] as const;

export interface ObservacionDocumento {
  campo: string;
  expediente: string;
  origen: 'alumno' | 'expediente' | 'programa' | 'configuracion' | 'acta' | 'foto' | 'xml';
  xml?: string;
  aviso?: boolean;
}

const normalizar = (texto?: string | null) =>
  (texto || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase().trim().replace(/\s+/g, ' ');
const clave = (valor?: string | null) => (valor || '').trim().toUpperCase();

export function nombreAlumnoDocumento(alumno: AlumnoDocumento): string {
  return [alumno.nombres, alumno.apellido_paterno, alumno.apellido_materno].filter(Boolean).join(' ').trim() || alumno.nombre_completo;
}

export function datosProgramaDocumento(programa: AlumnoPrograma) {
  const plan = programa.planes_estudio;
  const carrera = plan?.carreras || plan?.carrera;
  const nivel = normalizar(carrera?.nivel_educativo);
  const nombreCarrera = carrera?.nombre?.trim() || '';
  const nombre = nivel && nombreCarrera && !normalizar(nombreCarrera).startsWith(nivel + ' ')
    ? carrera?.nivel_educativo + ' en ' + nombreCarrera : nombreCarrera;
  return { nombre, nivel, claveCarrera: carrera?.clave || '', rvoe: plan?.rvoe || '', fechaRvoe: plan?.fecha_rvoe || '', plan: plan?.nombre || '', clavePlan: plan?.clave_legado || '' };
}

export function datosRegistroActa(ficha: FichaTitulacion) {
  const esExamen = esModalidadExamen(ficha.modalidad);
  const asiento = (valor: number | null | undefined, longitud: number) =>
    valor != null && Number.isInteger(valor) && valor >= 0 ? String(valor).padStart(longitud, '0') : '';
  return {
    esExamen,
    fecha: (esExamen ? ficha.fecha_examen : ficha.fecha_exencion) || '',
    etiquetaFecha: esExamen ? 'Fecha de examen' : 'Fecha de exención',
    libro: asiento(ficha.libro, 3),
    foja: asiento(ficha.foja, 4),
    folio: ficha.folio_control?.trim() || '',
  };
}

export function fundamentoPredeterminadoActa(modalidad?: string | null, nivel?: string) {
  switch (normalizar(modalidad).replace(/^POR /, '')) {
    case 'TESIS': return 'Artículo 196';
    case 'ESTUDIOS DE POSGRADO':
    case 'ESTUDIOS DE POSGRADOS': return 'Artículo 223';
    case 'RENDIMIENTO ACADEMICO': return 'Artículo 233 (RA)';
    case 'ALTO RENDIMIENTO ACADEMICO': return 'Artículo 235 (ARA)';
    case 'TESINA': return normalizar(nivel) === 'ESPECIALIDAD' ? 'Artículo 237' : '';
    default: return '';
  }
}

export function iniciarDatosActa(config: Pick<AppConfig, 'directorNombre' | 'directorCargo'>, modalidad?: string | null, nivel?: string): DatosActaImpresion {
  return { lugar: 'Ciudad de México', hora: '', fundamento: fundamentoPredeterminadoActa(modalidad, nivel),
    tema: '', resultado: '', presidente: '', secretario: '', vocal: '',
    autoridad: config.directorNombre || '', cargoAutoridad: config.directorCargo || '' };
}

export function revisarDocumentoTitulacion(
  tipo: TipoDocumentoTitulacion, version: VersionDocumentoTitulacion,
  alumno: AlumnoDocumento, programa: AlumnoPrograma, ficha: FichaTitulacion,
  xml: TituloAutenticado | null, fotoLista: boolean, acta: DatosActaImpresion, config: Pick<AppConfig, 'claveInstitucion'>,
): ObservacionDocumento[] {
  const datos = datosProgramaDocumento(programa), registro = datosRegistroActa(ficha);
  const errores: ObservacionDocumento[] = [];
  const falta = (campo: string, valor: string | null | undefined, origen: ObservacionDocumento['origen'] = 'acta') => {
    if (!valor?.trim()) errores.push({ campo, origen, expediente: 'Pendiente de capturar' });
  };
  const cotejar = (campo: string, guardado: string, importado: string, origen: ObservacionDocumento['origen'], formatear = normalizar) => {
    if (!formatear(guardado) || formatear(guardado) !== formatear(importado))
      errores.push({ campo, origen, expediente: guardado, xml: importado });
  };
  if (ficha.alumno_programa_id !== programa.id || ficha.alumno_id !== alumno.id || programa.alumno_id !== alumno.id || ficha.archivado_en)
    return [{ campo: 'Asociación', origen: 'expediente', expediente: 'La ficha activa debe corresponder al alumno y programa elegidos.' }];

  if (!['LICENCIATURA', 'ESPECIALIDAD'].includes(datos.nivel))
    errores.push({ campo: 'Nivel educativo', origen: 'programa', expediente: 'El piloto admite licenciatura y especialidad.' });
  if (!xml || tipo === 'acta') {
    falta('Nombre de la carrera', datos.nombre, 'programa');
    falta('RVOE del plan', datos.rvoe, 'programa');
    falta('Modalidad en el expediente', ficha.modalidad, 'expediente');
    falta('Folio de control en el expediente', registro.folio, 'expediente');
    if (!esFechaDocumento(registro.fecha)) falta(registro.etiquetaFecha + ' válida en el expediente', '', 'expediente');
  }
  falta('Libro en el expediente', registro.libro, 'expediente');
  falta('Foja en el expediente', registro.foja, 'expediente');
  if (version === 'digital' && !fotoLista) falta('Fotografía para la versión digital', '', 'foto');

  if (tipo === 'acta') {
    if (!esFechaDocumento(datos.fechaRvoe)) falta('Fecha del RVOE en el plan', '', 'programa');
    else if (registro.fecha && datos.fechaRvoe > registro.fecha)
      errores.push({ campo: 'Fecha del RVOE', origen: 'programa', expediente: 'El RVOE del plan es posterior a la fecha del acto.' });
    falta('Lugar del acto', acta.lugar);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(acta.hora)) falta('Hora válida del acto', '');
    falta('Fundamento normativo', acta.fundamento);
    falta('Persona que da el visto bueno', acta.autoridad);
    falta('Cargo de quien da el visto bueno', acta.cargoAutoridad);
    if (registro.esExamen) {
      falta('Tema de la tesis o tesina', acta.tema);
      falta('Resultado del examen', acta.resultado);
      falta('Presidencia del jurado', acta.presidente);
      falta('Secretaría del jurado', acta.secretario);
      falta('Vocalía del jurado', acta.vocal);
      const jurado = [acta.presidente, acta.secretario, acta.vocal].map(normalizar);
      if (jurado.every(Boolean) && new Set(jurado).size !== jurado.length)
        errores.push({ campo: 'Jurado', origen: 'acta', expediente: 'Revisa los nombres repetidos entre los tres cargos.' });
    }
    return errores;
  }

  if (!xml) {
    falta('XML autenticado', '', 'xml');
    return errores;
  }
  cotejar('CURP', alumno.curp || '', xml.curp, 'alumno', clave);
  cotejar('Institución', INSTITUCION_TITULACION, xml.institucion, 'xml');
  cotejar('Clave de institución', config.claveInstitucion || '', xml.claveInstitucion, 'configuracion', clave);
  cotejar('Carrera', datos.nombre, xml.carrera, 'programa');
  cotejar('Clave de carrera', datos.claveCarrera, xml.claveCarrera, 'programa', clave);
  cotejar('RVOE del plan', datos.rvoe, xml.rvoe, 'programa', clave);
  cotejar('Folio de control', registro.folio, xml.folioControl, 'expediente', clave);
  if (idModalidadTitulo(ficha.modalidad) !== xml.idModalidad ||
      (xml.idModalidad === '6' && !['OTRO', normalizar(ficha.modalidad)].includes(normalizar(xml.modalidad))))
    errores.push({ campo: 'Modalidad', origen: 'expediente', expediente: ficha.modalidad || '', xml: xml.modalidad });
  cotejar(registro.etiquetaFecha, registro.fecha, registro.esExamen ? xml.fechaExamen : xml.fechaExencion, 'expediente', clave);
  if (alumno.nombres && alumno.apellido_paterno && normalizar(nombreAlumnoDocumento(alumno)) !== normalizar(xml.nombre))
    errores.push({ campo: 'Nombre del alumno', origen: 'alumno', expediente: nombreAlumnoDocumento(alumno), xml: xml.nombre });
  if (xml.idModalidad === '6' && normalizar(xml.modalidad) === 'OTRO' && ficha.modalidad)
    errores.push({ campo: 'Modalidad institucional', origen: 'expediente', expediente: ficha.modalidad, xml: xml.modalidad, aviso: true });
  return errores;
}
