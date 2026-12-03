import { esExtraordinario } from './captura';

export const FILTRO_CALIFICACIONES_BOLETA =
  'inscripcion_origen_id.is.null,tipo_evaluacion.not.in.(EXTRAORDINARIO_1,EXTRAORDINARIO_2)';

interface Evaluacion {
  alumno_id?: string;
  asignatura_id?: string;
  ciclo_id?: string | null;
  ciclo_legado?: string | null;
  tipo_evaluacion?: string | null;
  inscripcion_origen_id?: string | null;
  calificacion_final?: number | null;
}

/** Una fila por materia en la boleta del ciclo. Los intentos se consultan en el historial. */
export function evaluacionesParaBoleta<T extends Evaluacion>(evaluaciones: readonly T[]): T[] {
  const filas = new Map<string, T>();
  evaluaciones.forEach((evaluacion, indice) => {
    const esExtra = esExtraordinario(evaluacion.tipo_evaluacion);
    if (esExtra && evaluacion.inscripcion_origen_id) return;
    const clave = evaluacion.asignatura_id
      ? JSON.stringify([evaluacion.alumno_id, evaluacion.asignatura_id, evaluacion.ciclo_id || evaluacion.ciclo_legado])
      : String(indice);
    const actual = filas.get(clave);
    const actualEsExtra = esExtraordinario(actual?.tipo_evaluacion);
    if (!actual || (actualEsExtra && !esExtra) || (actualEsExtra === esExtra
      && (evaluacion.calificacion_final ?? -Infinity) > (actual.calificacion_final ?? -Infinity))) {
      filas.set(clave, evaluacion);
    }
  });
  return [...filas.values()];
}

/** En certificación cada asignatura acredita una sola vez, conservando el intento fuente. */
export function acreditacionesUnicas<T extends Evaluacion>(evaluaciones: readonly T[], minimo: number): T[] {
  const materias = new Map<string, T>();
  for (const evaluacion of evaluaciones) {
    const { asignatura_id: id, calificacion_final: nota } = evaluacion;
    if (!id || nota == null || nota < minimo || nota > 10) continue;
    if (nota > (materias.get(id)?.calificacion_final ?? -Infinity)) materias.set(id, evaluacion);
  }
  return [...materias.values()];
}
