import { normalizeGrado } from './formatUtils';

export interface AsignaturaNuevoGrupo {
  id: string;
  nombre: string;
  clave_legado: string;
  numero_periodo: number | null;
  activo: boolean | null;
}

export interface AlumnoNuevoGrupo {
  id: string;
  nombre_completo: string;
  matricula: string | null;
  licenciatura: string | null;
  grado_actual: string | null;
  turno: string | null;
  estatus: string | null;
  planVigenteIds?: string[];
}

const ordenNatural = new Intl.Collator('es-MX', { numeric: true, sensitivity: 'base' });
type DatosOrdenAlumno = Pick<AlumnoNuevoGrupo, 'nombre_completo' | 'matricula'>;
type DatosOrdenAsignatura = Pick<AsignaturaNuevoGrupo, 'nombre' | 'clave_legado'> & { numero_periodo?: number | null };

export function compararAlumnosGrupo(a?: DatosOrdenAlumno | null, b?: DatosOrdenAlumno | null): number {
  return Number(!a?.nombre_completo) - Number(!b?.nombre_completo)
    || ordenNatural.compare(a?.nombre_completo ?? '', b?.nombre_completo ?? '')
    || ordenNatural.compare(a?.matricula ?? '', b?.matricula ?? '');
}

export const periodosDelPlan = (asignaturas: AsignaturaNuevoGrupo[]): number[] =>
  [...new Set(asignaturas.filter(a => a.activo !== false && Number.isInteger(a.numero_periodo) && (a.numero_periodo || 0) > 0)
    .map(a => a.numero_periodo as number))].sort((a, b) => a - b);

export const asignaturasDelGrado = (asignaturas: AsignaturaNuevoGrupo[], grado: number): string[] =>
  asignaturas.filter(a => a.activo !== false && a.numero_periodo === grado).map(a => a.id);

export const coincideAlumnoGrupo = (alumno: AlumnoNuevoGrupo, carrera: string, grado: number, turno: string): boolean =>
  alumno.estatus?.toUpperCase() === 'ACTIVO'
  && normalizeGrado(alumno.grado_actual) === String(grado)
  && alumno.turno?.trim().toUpperCase() === turno.toUpperCase()
  && !!carrera
  && !!alumno.licenciatura
  && alumno.licenciatura.toLocaleLowerCase('es').includes(carrera.toLocaleLowerCase('es'));

export const coincideAlumnoMultigrado = (alumno: AlumnoNuevoGrupo, planId: string, gradoInicio: number, gradoFin: number, turno: string): boolean => {
  const grado = Number(normalizeGrado(alumno.grado_actual));
  return alumno.estatus?.toUpperCase() === 'ACTIVO'
    && alumno.planVigenteIds?.includes(planId) === true
    && Number.isInteger(grado) && grado >= gradoInicio && grado <= gradoFin
    && alumno.turno?.trim().toUpperCase() === turno.toUpperCase();
};

export function compararAsignaturasGrupo(grado?: number | null) {
  const esDelGrado = (materia?: DatosOrdenAsignatura | null) => grado != null && materia?.numero_periodo === grado;
  return (a?: DatosOrdenAsignatura | null, b?: DatosOrdenAsignatura | null): number =>
    Number(esDelGrado(b)) - Number(esDelGrado(a))
    || (a?.numero_periodo ?? Number.MAX_SAFE_INTEGER) - (b?.numero_periodo ?? Number.MAX_SAFE_INTEGER)
    || Number(!a?.clave_legado) - Number(!b?.clave_legado)
    || ordenNatural.compare(a?.clave_legado ?? '', b?.clave_legado ?? '')
    || ordenNatural.compare(a?.nombre ?? '', b?.nombre ?? '');
}

export const ordenarAsignaturasGrupo = <T extends DatosOrdenAsignatura>(asignaturas: T[], grado: number): T[] =>
  [...asignaturas].sort(compararAsignaturasGrupo(grado));
