import type { Alumno } from '../types';

/**
 * Columnas ligeras de operación diaria para el padrón global de alumnos en Zustand.
 * Declarada como literal `const` para que el parser de tipos de PostgREST valide
 * las columnas en compilación sin producir `GenericStringError`.
 */
export const SELECT_ALUMNO_OPERATIVO =
  'id, matricula, nombre_completo, apellido_paterno, apellido_materno, nombres, nombre_requiere_revision, licenciatura, grado_actual, turno, estatus, beca_porcentaje, beca_tipo, saldo_a_favor, ciclo_ultima_asignacion_grado, observaciones_pago_titulacion, curp, email, telefono, celular, kardex_sincronizado, kardex_sincronizado_at' as const;

/**
 * Columnas extendidas requeridas únicamente por columnas opcionales de
 * ReporteListadoGeneral (edad, sexo, nacimiento, procedencia, residencia,
 * domicilio y medio de conocimiento).
 */
export const SELECT_ALUMNO_PERFIL_LISTADO =
  'id, fecha_nacimiento, estado_nacimiento, sexo, id_sexo, domicilio, cp, municipio, estado, escuela_procedencia, estado_escolaridad, medio_conocimiento_escuela' as const;

/**
 * Proyección explícita completa (sin '*') para la consulta individual en
 * TabDatosGenerales (`getAlumnoById`).
 */
export const SELECT_ALUMNO_DETALLE_COMPLETO =
  `${SELECT_ALUMNO_OPERATIVO}, fecha_nacimiento, estado_nacimiento, nacionalidad, sexo, id_sexo, domicilio, cp, municipio, estado, escuela_procedencia, estado_escolaridad, fecha_terminacion_procedencia, discapacidad, lengua_indigena, medio_conocimiento_escuela, crm_lead_id, observaciones_rechazo, sincronizado_el, numero_legado` as const;

/**
 * Columnas estrictamente utilizadas por ModalSincronizacionGES al comparar
 * alumnos web contra el legado GES.
 */
export const SELECT_ALUMNO_GES =
  'id, matricula, nombre_completo, apellido_paterno, apellido_materno, nombres, curp, fecha_nacimiento, sexo, domicilio, cp, municipio, estado, telefono, celular, email, nacionalidad, escuela_procedencia, discapacidad, lengua_indigena, estado_nacimiento, estado_escolaridad, sincronizado_el' as const;

export const COLUMNAS_LISTADO_PERFIL_EXTENDIDO = [
  'edad',
  'sexo',
  'nacimiento',
  'procedencia',
  'escuelaProcedencia',
  'residencia',
  'domicilio',
  'medioConocimiento',
] as const;

const SET_COLUMNAS_EXTENDIDAS = new Set<string>(COLUMNAS_LISTADO_PERFIL_EXTENDIDO);

export function requierePerfilExtendidoListado(seleccion: readonly string[]): boolean {
  return seleccion.some(col => SET_COLUMNAS_EXTENDIDAS.has(col));
}

export function combinarPerfilExtendidoAlumnos(
  alumnos: readonly Alumno[],
  perfiles: readonly Partial<Alumno>[],
): Alumno[] {
  if (!perfiles.length) return [...alumnos];
  const mapa = new Map<string, Partial<Alumno>>();
  for (const perfil of perfiles) {
    if (perfil.id) mapa.set(perfil.id, perfil);
  }
  return alumnos.map(alumno => {
    const extra = mapa.get(alumno.id);
    return extra ? { ...alumno, ...extra } : alumno;
  });
}
