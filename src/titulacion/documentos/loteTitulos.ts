import type { AlumnoPrograma, FichaTitulacion } from '../../types';
import { datosProgramaDocumento, datosRegistroActa, iniciarDatosActa, revisarDocumentoTitulacion,
  type AlumnoDocumento, type ObservacionDocumento, type VersionDocumentoTitulacion } from './dominio';
import type { Encuadre } from './fotografia';
import type { TituloAutenticado, XmlTituloCargado } from './xmlTitulo';

export interface ExpedienteTitulo {
  alumno: AlumnoDocumento;
  programa: AlumnoPrograma;
  ficha: FichaTitulacion;
}

export type CotejoTitulo = {
  expediente?: ExpedienteTitulo;
  motivo?: string;
  observaciones?: ObservacionDocumento[];
  huella?: string;
};

export interface FilaLoteTitulo {
  id: string;
  archivo: string;
  xml?: XmlTituloCargado;
  errorXml?: string;
  errorReemplazoXml?: string;
  cotejo?: CotejoTitulo;
  foto?: { archivo: File; encuadre: Encuadre; sugerida?: boolean };
  revisadas: VersionDocumentoTitulacion[];
  exportadas: VersionDocumentoTitulacion[];
  erroresPdf?: Partial<Record<VersionDocumentoTitulacion, string>>;
}

export const VERSIONES_TITULO: Record<VersionDocumentoTitulacion, string> = { digital: 'Digital', impresion: 'Impresión' };
export const claveTitulo = (dato?: string | null) => (dato || '').trim().toUpperCase();
export const actaVaciaTitulo = iniciarDatosActa({ directorNombre: '', directorCargo: '' });

export function cotejarTituloLote(xml: TituloAutenticado, alumno: AlumnoDocumento,
  programas: AlumnoPrograma[], fichas: FichaTitulacion[], claveInstitucion: string): CotejoTitulo {
  const posiblesProgramas = programas.filter(programa => {
    const datos = datosProgramaDocumento(programa);
    return programa.alumno_id === alumno.id && claveTitulo(datos.claveCarrera) === claveTitulo(xml.claveCarrera)
      && claveTitulo(datos.rvoe) === claveTitulo(xml.rvoe);
  });
  if (!posiblesProgramas.length) return { motivo: 'La clave de carrera y el RVOE del XML no coinciden con los programas del alumno.' };

  const ids = new Set(posiblesProgramas.map(p => p.id));
  const activas = fichas.filter(f => f.alumno_id === alumno.id && f.alumno_programa_id && ids.has(f.alumno_programa_id) && !f.archivado_en);
  const folios = activas.filter(f => claveTitulo(f.folio_control) === claveTitulo(xml.folioControl));
  const ficha = folios.length === 1 ? folios[0] : posiblesProgramas.length === 1 && activas.length === 1 ? activas[0] : undefined;
  const programa = posiblesProgramas.find(p => p.id === ficha?.alumno_programa_id);
  if (!ficha || !programa || activas.filter(f => f.alumno_programa_id === programa.id).length !== 1) {
    return { motivo: !activas.length ? 'No hay ficha activa de titulación para los programas que coinciden con el XML.'
      : 'Hay más de una asociación posible. Revisa que una sola ficha activa coincida con el folio de control.' };
  }

  const observaciones = revisarDocumentoTitulacion('titulo', 'impresion', alumno, programa, ficha, xml, false,
    actaVaciaTitulo, { claveInstitucion });
  const expediente = { alumno, programa, ficha };
  const huella = JSON.stringify([alumno, programa.id, datosProgramaDocumento(programa), ficha.id, ficha.modalidad,
    datosRegistroActa(ficha), claveInstitucion]);
  return { expediente, observaciones, huella };
}

export function detectarFoliosDuplicados(filas: FilaLoteTitulo[]): Set<string> {
  const vistos = new Map<string, string>();
  const duplicados = new Set<string>();
  for (const { id, xml } of filas) {
    if (!xml) continue;
    const { folioDigital, folioControl, claveInstitucion } = xml.datos;
    for (const clave of ['digital:' + claveTitulo(folioDigital), 'control:' + claveTitulo(claveInstitucion) + '/' + claveTitulo(folioControl)]) {
      const anterior = vistos.get(clave);
      if (anterior) { duplicados.add(anterior); duplicados.add(id); }
      else vistos.set(clave, id);
    }
  }
  return duplicados;
}

export function puedePrepararVersion(fila: FilaLoteTitulo, version: VersionDocumentoTitulacion, duplicado: boolean) {
  return !duplicado && Boolean(fila.xml && fila.cotejo?.expediente && !fila.cotejo.observaciones?.some(o => !o.aviso))
    && (version === 'impresion' || Boolean(fila.foto));
}

export function sugerirFotosPorFolio(filas: FilaLoteTitulo[], fotos: File[]): Map<string, File> {
  const duplicados = detectarFoliosDuplicados(filas);
  const porNombre = new Map<string, File[]>();
  for (const foto of fotos) {
    const clave = claveTitulo(foto.name.replace(/\.[^.]+$/, ''));
    porNombre.set(clave, [...(porNombre.get(clave) ?? []), foto]);
  }
  const sugerencias = new Map<string, File>();
  for (const fila of filas) {
    if (!fila.xml || fila.foto || duplicados.has(fila.id)) continue;
    const coincidencias = porNombre.get(claveTitulo(fila.xml.datos.folioControl));
    if (coincidencias?.length === 1 && !filas.some(otra => otra.foto?.archivo === coincidencias[0]))
      sugerencias.set(fila.id, coincidencias[0]);
  }
  return sugerencias;
}

export function rutaPdfLote(fila: FilaLoteTitulo, version: VersionDocumentoTitulacion): string {
  const nivel = fila.cotejo?.expediente && datosProgramaDocumento(fila.cotejo.expediente.programa).nivel;
  const etiqueta = nivel === 'ESPECIALIDAD' ? 'Diploma' : 'Titulo';
  const folio = fila.xml?.datos.folioControl.replace(/[^a-z0-9-]/gi, '-') || 'documento';
  return `${version === 'digital' ? 'digital' : 'impresion'}/${etiqueta}-${folio}`;
}
