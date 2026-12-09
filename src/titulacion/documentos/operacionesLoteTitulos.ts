import { consultarAlumnosDocumentoPorCurp, consultarClaveInstitucionDocumento, consultarTitulacion } from '../../services/titulacionService';
import { actaVaciaTitulo, cotejarTituloLote, type CotejoTitulo, type FilaLoteTitulo } from './loteTitulos';
import type { VersionDocumentoTitulacion } from './dominio';
import { cargarFotoDocumento, MARCO_TITULO, recortarFoto } from './fotografia';

export const mensajeLoteTitulo = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';

export async function comprobarExpedientesLote(filas: FilaLoteTitulo[]): Promise<Map<string, CotejoTitulo>> {
  const resultados = new Map<string, CotejoTitulo>();
  const conXml = filas.flatMap(fila => fila.xml ? [{ id: fila.id, datos: fila.xml.datos }] : []);
  if (!conXml.length) return resultados;
  let claveInstitucion: string;
  try {
    claveInstitucion = await consultarClaveInstitucionDocumento(AbortSignal.timeout(15000));
  } catch (error) {
    return new Map(conXml.map(fila => [fila.id, { motivo: mensajeLoteTitulo(error) }]));
  }

  const consultarCurp = async (curp: string) => {
    const signal = AbortSignal.timeout(15000);
    const alumnos = await consultarAlumnosDocumentoPorCurp(curp, signal);
    if (alumnos.length !== 1) return { motivo: alumnos.length ? 'La CURP aparece en más de una ficha de alumno.' : 'No se encontró un alumno con la CURP del XML.' };
    const alumno = alumnos[0];
    const { programas, fichas } = await consultarTitulacion(alumno.id, signal);
    return { alumno, programas, fichas };
  };

  const consultas = new Map<string, ReturnType<typeof consultarCurp>>();
  const simultaneas = 3;
  for (let i = 0; i < conXml.length; i += simultaneas) {
    await Promise.all(conXml.slice(i, i + simultaneas).map(async ({ id, datos }) => {
      try {
        const curp = datos.curp.toUpperCase();
        const consulta = consultas.get(curp) ?? consultarCurp(curp);
        consultas.set(curp, consulta);
        const datosAlumno = await consulta;
        resultados.set(id, datosAlumno.alumno
          ? cotejarTituloLote(datos, datosAlumno.alumno, datosAlumno.programas, datosAlumno.fichas, claveInstitucion)
          : { motivo: datosAlumno.motivo });
      } catch (error) {
        resultados.set(id, { motivo: mensajeLoteTitulo(error) });
      }
    }));
  }
  return resultados;
}

export function prepararGeneradorLote() {
  return import('./pdfDocumentos').then(async modulo => {
    const recursos = await modulo.cargarRecursosDocumento('titulo');
    return async (fila: FilaLoteTitulo, version: VersionDocumentoTitulacion) => {
      if (!fila.cotejo?.expediente || !fila.xml) throw new Error('Vuelve a comprobar el expediente.');
      let foto: string | undefined;
      if (version === 'digital' && fila.foto) {
        const cargada = await cargarFotoDocumento(fila.foto.archivo);
        try { foto = recortarFoto(cargada.imagen, MARCO_TITULO, fila.foto.encuadre); }
        finally { URL.revokeObjectURL(cargada.url); }
      }
      return modulo.crearPdfDocumento({ ...fila.cotejo.expediente, tipo: 'titulo', version, xml: fila.xml,
        acta: actaVaciaTitulo, foto, borrador: false }, recursos).output('blob');
    };
  });
}
