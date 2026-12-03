import { supabase } from '../lib/supabase';
import { errorOperacionAcademica } from './operacionesAcademicasService';

interface IntentoHistoricoPorRevisar {
  id: string;
  tipo: string;
  calificacion: number | null;
  ciclo: string;
  tipo_periodo: string | null;
  detalle: string;
}

export interface MateriaRegularizacion {
  id: string;
  asignatura: string;
  clave: string | null;
  plan: string;
  clave_plan: string | null;
  final_ordinaria: number | null;
  revision: string | null;
  estado: {
    minima: number;
    primera: number | null;
    segunda: number | null;
    tiene_recursamiento: boolean;
    bloqueo: string | null;
    historial_por_revisar?: IntentoHistoricoPorRevisar[];
    siguiente_extraordinario: 1 | 2 | null;
    permite_recursamiento: boolean;
  };
  recursamiento: { ciclo: string; grupo: string; nota: number | null } | null;
  extraordinarios?: {
    numero: 1 | 2;
    ciclo_id: string;
    nombre: string;
    tipo_periodo: string | null;
    fecha_inicio: string | null;
  }[];
}

export interface GrupoRecursamiento {
  id: string;
  ciclo_id: string;
  ciclo: string;
  tipo_periodo: string | null;
  grupo: string;
  turno: string | null;
}

export async function consultarRegularizacion(alumnoId: string, cicloId: string, signal: AbortSignal): Promise<MateriaRegularizacion[]> {
  const { data, error } = await supabase.rpc('calificaciones_regularizacion_v1', {
    p_alumno: alumnoId,
    p_ciclo: cicloId,
  }).abortSignal(signal);
  if (error?.code === 'PGRST202') throw new Error('El guardado de intentos aún no está disponible en esta instalación.');
  if (error) throw errorOperacionAcademica(error);
  if (!Array.isArray(data)) throw new Error('La consulta de intentos está incompleta.');
  return data;
}

export async function consultarGruposRecursamiento(origenId: string, signal: AbortSignal): Promise<GrupoRecursamiento[]> {
  const { data, error } = await supabase.rpc('calificaciones_grupos_recursamiento_v1', { p_origen: origenId }).abortSignal(signal);
  if (error) throw errorOperacionAcademica(error);
  return data ?? [];
}

type IntentoNuevo = { tipo: 'EXTRAORDINARIO'; numero: 1 | 2; nota: number; cicloId: string } | { tipo: 'RECURSAMIENTO'; grupoId: string };

export async function guardarIntento(materia: MateriaRegularizacion, intento: IntentoNuevo) {
  const { data, error } = await supabase.rpc('calificaciones_guardar_intento_v2', {
    p_origen: materia.id,
    p_revision: materia.revision,
    p_tipo: intento.tipo,
    p_numero: intento.tipo === 'EXTRAORDINARIO' ? intento.numero : null,
    p_nota: intento.tipo === 'EXTRAORDINARIO' ? intento.nota : null,
    p_grupo: intento.tipo === 'RECURSAMIENTO' ? intento.grupoId : null,
    p_ciclo_extraordinario: intento.tipo === 'EXTRAORDINARIO' ? intento.cicloId : null,
  });
  if (error && (error.code === 'PGRST202' || error.code === '42883')) {
    throw new Error('Se requiere actualizar la base de datos para guardar el ciclo del extraordinario. La captura se conserva.');
  }
  if (error?.code === '23505') {
    if (error.message.includes('inscripciones_academicas_alumno_asignatura_ciclo_key')) {
      throw new Error('El servidor conserva la regla anterior de calificaciones. Actualiza la base de datos para guardar ambos intentos.');
    }
    throw new Error('Ya existe un registro para este intento. Actualiza la consulta antes de guardarlo de nuevo.');
  }
  if (error) throw errorOperacionAcademica(error);
  if (typeof data !== 'string') throw new Error('La confirmación del registro no llegó. Actualiza los intentos.');
}
