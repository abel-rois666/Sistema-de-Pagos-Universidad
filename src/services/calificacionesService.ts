import { supabase, fetchAllSupabase } from '../lib/supabase';
import { esExtraordinario } from '../calificaciones/captura';
import { errorOperacionAcademica } from './operacionesAcademicasService';
import type { Carrera, InscripcionAcademica } from '../types';

interface MateriaCaptura {
  nombre: string;
  clave_legado: string | null;
  plan: { carrera_id: string } | null;
}

interface VinculoCaptura {
  grupo_id: string;
  asignatura_id: string | null;
  grupo: { codigo_grupo: string; ciclo_id: string } | null;
}

export interface CiclosCapturaIndividual {
  vinculos: VinculoCaptura[];
  ciclosIds: ReadonlySet<string>;
}

export async function consultarCiclosCapturaIndividual(alumnoId: string, signal: AbortSignal): Promise<CiclosCapturaIndividual> {
  const [grupos, historial] = await Promise.all([
    fetchAllSupabase(() => supabase.from('alumnos_grupos')
      .select('grupo_id,asignatura_id,grupo:grupos!inner(codigo_grupo,ciclo_id)')
      .eq('alumno_id', alumnoId).order('id').abortSignal(signal)),
    fetchAllSupabase(() => supabase.from('inscripciones_academicas')
      .select('ciclo_id').eq('alumno_id', alumnoId).not('ciclo_id', 'is', null).order('id').abortSignal(signal)),
  ]);
  if (grupos.error) throw errorOperacionAcademica(grupos.error);
  if (historial.error) throw errorOperacionAcademica(historial.error);
  const vinculos: VinculoCaptura[] = grupos.data || [];
  const ciclosIds = new Set<string>();
  for (const { grupo } of vinculos) if (grupo?.ciclo_id) ciclosIds.add(grupo.ciclo_id);
  for (const { ciclo_id } of historial.data || []) if (ciclo_id) ciclosIds.add(ciclo_id);
  return { vinculos, ciclosIds };
}

const CAMPOS_MATERIA_CAPTURA = 'nombre,clave_legado,plan:planes_estudio(carrera_id)';

export interface AsignaturaCapturaIndividual {
  asignatura_id: string;
  ciclo_id: string;
  asignaturas: MateriaCaptura;
  nivel_educativo: string;
  minima_aprobatoria: number;
}

export async function consultarCapturaIndividual(
  alumnoId: string, cicloId: string, vinculos: readonly VinculoCaptura[], carreras: readonly Carrera[], signal: AbortSignal,
) {
  const delCiclo = vinculos.filter(fila => fila.grupo?.ciclo_id === cicloId);
  const grupoIds = [...new Set(delCiclo.map(fila => fila.grupo_id))];
  const [asignadas, historial] = await Promise.all([
    grupoIds.length ? fetchAllSupabase(() => supabase.from('docentes_grupos_asignaturas')
      .select(`asignatura_id,grupo_id,materia:asignaturas(${CAMPOS_MATERIA_CAPTURA})`)
      .in('grupo_id', grupoIds).order('id').abortSignal(signal)) : Promise.resolve({ data: [], error: null }),
    fetchAllSupabase(() => supabase.from('inscripciones_academicas')
      .select(`*,materia:asignaturas(${CAMPOS_MATERIA_CAPTURA})`)
      .eq('alumno_id', alumnoId).eq('ciclo_id', cicloId).order('id').abortSignal(signal)),
  ]);
  if (asignadas.error) throw errorOperacionAcademica(asignadas.error);
  if (historial.error) throw errorOperacionAcademica(historial.error);

  const materias = new Map<string, AsignaturaCapturaIndividual>();
  const calificaciones: Record<string, Partial<InscripcionAcademica>> = {};
  const anadirMateria = (id: string, materia: MateriaCaptura | null) => {
    if (materias.has(id) || !materia) return;
    const carrera = carreras.find(item => item.id === materia.plan?.carrera_id);
    materias.set(id, {
      asignatura_id: id, ciclo_id: cicloId, asignaturas: materia,
      nivel_educativo: carrera?.nivel_educativo || 'Licenciatura',
      minima_aprobatoria: carrera?.calificacion_minima_aprobatoria || 6,
    });
  };

  for (const fila of asignadas.data || []) {
    if (!delCiclo.some(vinculo => vinculo.grupo_id === fila.grupo_id
      && (!vinculo.asignatura_id || vinculo.asignatura_id === fila.asignatura_id))) continue;
    anadirMateria(fila.asignatura_id, fila.materia);
  }
  for (const fila of historial.data || []) {
    // El control de concurrencia recibe solo columnas de la inscripción, sin relaciones anidadas.
    const { materia, ...inscripcion } = fila;
    if (esExtraordinario(inscripcion.tipo_evaluacion)) continue;
    anadirMateria(inscripcion.asignatura_id, materia);
    calificaciones[inscripcion.asignatura_id] = inscripcion;
  }
  return {
    materias: [...materias.values()].sort((a, b) => a.asignaturas.nombre.localeCompare(b.asignaturas.nombre, 'es-MX')),
    calificaciones,
    grupos: [...new Set(delCiclo.flatMap(fila => fila.grupo?.codigo_grupo ? [fila.grupo.codigo_grupo] : []))].join(', '),
  };
}

/** Guarda el lote completo; jamás intenta DELETE y UPSERT separados como respaldo. */
export async function guardarCalificacionesLote(filas: Partial<InscripcionAcademica>[], limpiar: string[], originales: Record<string, Partial<InscripcionAcademica>>) {
  const { data, error } = await supabase.rpc('guardar_calificaciones_lote_v1', {
    p_filas: filas,
    p_limpiar: limpiar,
    p_originales: Object.values(originales).filter(fila => Boolean(fila.id)),
  });
  if (error) throw errorOperacionAcademica(error);
  if (data !== filas.length + limpiar.length) throw new Error('La confirmación del lote está incompleta. Actualiza antes de reintentar.');
}
