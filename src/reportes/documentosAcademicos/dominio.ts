import type { EventoAcademico } from '../../calendario/service';
import { acreditacionesUnicas } from '../../calificaciones/lectura';
import { esExtraordinario } from '../../calificaciones/captura';
import { numeroGradoInscripcion } from '../../inscripciones/historial';
import { formatGrado } from '../../utils/formatUtils';
import { getCicloWeight } from '../../utils/kardexLogicUtils';
import { esAsignaturaIngles } from '../../utils/asignaturaIngles';
import { esComplementaria, participaEnPromedio, promedioCicloTruncado } from '../../utils/promedioAcademico';

export interface CicloDocumento {
  id: string; nombre: string; tipo_periodo: string | null;
  fecha_inicio: string | null; fecha_termino: string | null;
}

export interface MateriaDocumento {
  id: string; asignatura_id: string; ciclo_id: string | null; ciclo_legado: string | null;
  calificacion_final: number | null; tipo_evaluacion: string | null; ciclo: CicloDocumento | null; observaciones?: string | null;
  asignaturas: {
    nombre: string; clave_legado: string; creditos: number | null; numero_periodo: number | null;
    clasificacion_clave: string | null; clasificacion_nombre: string | null;
  };
}

export interface ProgramaDocumento {
  id: string; plan_id: string; estatus: string | null; es_vigente: boolean;
  plan: {
    nombre: string; clave_legado: string; tipo_periodo: string; modalidad: string | null;
    creditos_obligatorios: number | null; total_asignaturas: number | null; total_periodos: number | null;
    rvoe: string | null; fecha_rvoe: string | null;
    carrera: { nombre: string; clave: string | null; nivel_educativo: string | null; calificacion_minima_aprobatoria: number | null };
  };
}

export interface AlumnoDocumento {
  id: string; nombre_completo: string; matricula: string | null; curp: string | null;
  grado_actual: string | null; turno: string | null; ciclo_ultima_asignacion_grado: string | null;
}

export interface InscripcionDocumento {
  ciclo: CicloDocumento; grado: string; turno: string; origen: 'Inscripción confirmada' | 'Grupo asignado' | 'Historial ordinario';
}

export interface ExpedienteDocumento {
  alumno: AlumnoDocumento; programa: ProgramaDocumento; materias: MateriaDocumento[];
  inscripciones: InscripcionDocumento[];
}

export const normalizarDocumento = (valor: string | null | undefined) =>
  (valor || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

export function estatusDocumento(programa: ProgramaDocumento) {
  const estatus = normalizarDocumento(programa.estatus);
  return estatus === 'CURSANDO' ? 'ACTIVO' : estatus;
}

export const esEgresado = (estatus: string) => estatus === 'EGRESADO' || estatus === 'TITULADO';
export const tipoPeriodoDocumento = (valor: string) => {
  const periodo = normalizarDocumento(valor);
  if (/CUATRI|TETRA/.test(periodo)) return 'cuatrimestre';
  if (periodo.includes('SEMEST')) return 'semestre';
  if (periodo.includes('TRIMEST')) return 'trimestre';
  if (periodo.includes('BIMEST')) return 'bimestre';
  return 'periodo';
};

export function gradoDocumento(grado: string, periodo: string) {
  const numero = numeroGradoInscripcion(grado);
  return numero ? `${formatGrado(numero)} ${tipoPeriodoDocumento(periodo)}` : '';
}

export const fechaCortaDocumento = (valor?: string | null) =>
  valor && /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor.split('-').reverse().join('/') : '';

export function fechaLargaDocumento(valor: string) {
  return fechaCortaDocumento(valor) ? new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(`${valor}T12:00:00Z`)) : '';
}

export const fechaEmisionDocumento = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(new Date());

export const cicloMateria = (fila: MateriaDocumento) => fila.ciclo?.nombre || fila.ciclo_legado || '';

export function observacionMateria(fila: MateriaDocumento) {
  const tipo = normalizarDocumento(fila.tipo_evaluacion);
  const registro = normalizarDocumento(fila.observaciones);
  if (esExtraordinario(tipo)) return 'Extraordinario';
  if (tipo.includes('RECURS')) return 'Recursamiento';
  if (tipo.includes('EQUIVA') || registro === 'EQUIVALENCIA') return 'Equivalencia';
  if (tipo.includes('REVALID') || registro === 'REVALIDACION') return 'Revalidación';
  if (registro === 'RECURSAMIENTO') return 'Recursamiento';
  if (registro === 'EXTRAORDINARIO' || registro === 'EXAMEN EXTRAORDINARIO') return 'Extraordinario';
  return '';
}

export const esOrdinariaDocumento = (fila: MateriaDocumento) =>
  /^(?:ORDINARI[AO])?$/.test(normalizarDocumento(fila.tipo_evaluacion)) && !observacionMateria(fila);

export const esExtraoficialDocumento = (materia: MateriaDocumento['asignaturas']) =>
  esComplementaria(materia) || esAsignaturaIngles(materia.nombre);

function notaRegistrada(fila: MateriaDocumento) {
  const nota = fila.calificacion_final;
  return nota !== null && (nota === -555 || (Number.isFinite(nota) && nota >= 0 && nota <= 10));
}

/** Conserva el intento que respalda la nota, con su propio ciclo de evaluación. */
export function prepararHistorial(expediente: ExpedienteDocumento, soloAcreditadas = false) {
  const minimo = expediente.programa.plan.carrera.calificacion_minima_aprobatoria ?? 6;
  const evaluadas = expediente.materias.filter(notaRegistrada);
  const acreditadas = acreditacionesUnicas(evaluadas, minimo);
  const porMateria = new Map(acreditadas.map(fila => [fila.asignatura_id, fila]));
  if (!soloAcreditadas) {
    for (const fila of evaluadas) {
      const previa = porMateria.get(fila.asignatura_id);
      if (!previa || fila.calificacion_final! > previa.calificacion_final!) porMateria.set(fila.asignatura_id, fila);
    }
  }
  const filas = [...porMateria.values()].sort((a, b) =>
    (a.asignaturas.numero_periodo ?? Infinity) - (b.asignaturas.numero_periodo ?? Infinity)
    || getCicloWeight(cicloMateria(a)) - getCicloWeight(cicloMateria(b))
    || a.asignaturas.clave_legado.localeCompare(b.asignaturas.clave_legado, 'es', { numeric: true }));
  const computanCreditos = acreditadas.filter(fila => !esExtraoficialDocumento(fila.asignaturas));
  const creditos = computanCreditos.some(fila => fila.asignaturas.creditos == null) ? null
    : computanCreditos.reduce((total, fila) => total + (fila.asignaturas.creditos ?? 0), 0);
  return { filas, creditos, promedio: promedioDocumento(filas) };
}

export function promedioDocumento(filas: readonly MateriaDocumento[]) {
  const computables = filas.filter(fila => notaRegistrada(fila) && participaEnPromedio(fila.asignaturas));
  return computables.length ? promedioCicloTruncado(computables) : '';
}

export function compararCiclosDocumento(a: CicloDocumento, b: CicloDocumento) {
  if (a.fecha_inicio && b.fecha_inicio) return a.fecha_inicio.localeCompare(b.fecha_inicio)
    || a.nombre.localeCompare(b.nombre, 'es', { numeric: true });
  const pesoA = getCicloWeight(a.nombre), pesoB = getCicloWeight(b.nombre);
  return pesoA !== 999999 && pesoB !== 999999 ? pesoA - pesoB : 0;
}

export function vacacionesDocumento(eventos: readonly EventoAcademico[], inicio: string, fin: string) {
  const vacaciones = eventos.filter(e => e.tipo === 'VACACIONES' && fechaCortaDocumento(e.fecha_inicio)
    && fechaCortaDocumento(e.fecha_fin) && e.fecha_inicio <= e.fecha_fin);
  const nombreIntermedio = (e: EventoAcademico) => /INTERMEDI/.test(normalizarDocumento(e.nombre));
  const nombreIntersemestral = (e: EventoAcademico) => /INTERSEMESTR|INTERCUATRIMESTR|INTERPERIODO/.test(normalizarDocumento(e.nombre));
  const intermedio = vacaciones.filter(e => !nombreIntersemestral(e) && e.fecha_inicio >= inicio && e.fecha_fin <= fin);
  const intersemestral = vacaciones.filter(e => !nombreIntermedio(e) && e.fecha_inicio > fin);
  const mostrar = (filas: EventoAcademico[]) => filas.map(e =>
    `del ${fechaLargaDocumento(e.fecha_inicio)} al ${fechaLargaDocumento(e.fecha_fin)}`).join(' y ');
  const sinClasificar = vacaciones.some(e => !intermedio.includes(e) && !intersemestral.includes(e)
    && e.fecha_inicio <= fin && e.fecha_fin >= inicio);
  const nombre = intermedio.length === 1 ? normalizarDocumento(intermedio[0].nombre) : '';
  const motivoIntermedio = /SEMANA SANTA/.test(nombre) ? 'Semana Santa'
    : /DECEMBR|DICIEMBRE|NAVID/.test(nombre) ? 'decembrino' : '';
  return { intermedio: mostrar(intermedio), intersemestral: mostrar(intersemestral), motivoIntermedio, sinClasificar };
}
