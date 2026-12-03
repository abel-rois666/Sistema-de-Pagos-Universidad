import { supabase } from '../lib/supabase';
import { useAppStore } from '../store/useAppStore';
import { esExtraordinario } from '../calificaciones/captura';
import { errorOperacionAcademica } from '../services/operacionesAcademicasService';

export interface SyncKardexResult {
  success: boolean;
  message: string;
  registrosAfectados?: number;
  planesAfectados?: number;
}

async function prepKardexAlumno(
  alumno: { id: string; matricula: string | null; estatus: string | null },
  asignaturas: { id: string; clave_legado: string | null; plan_id: string | null }[],
  planes: { id: string; clave_legado: string | null; tipo_periodo: string | null }[],
  calificacionMinima: number = 6
): Promise<{ success: boolean; message: string; registrosFinales?: any[]; planIdsImportados?: string[] }> {
  if (!alumno.matricula) {
    return { success: false, message: 'El alumno no tiene una matrícula asignada.' };
  }

  const baseUrl = 'http://localhost:3001';
  const response = await fetch(`${baseUrl}/api/legacy/kardex/${alumno.matricula}?umbral=${calificacionMinima}`);
  
  if (!response.ok) {
    throw new Error(`Error HTTP! status: ${response.status}`);
  }
  const dataGES = await response.json();

  if (!dataGES || dataGES.length === 0) {
    return { success: false, message: 'No se encontraron registros en el historial del GES 4 para esta matrícula.' };
  }

  const registrosMapeados: any[] = [];
  
  for (const item of dataGES) {
    const planMatch = planes.find(p => p.clave_legado === item.clave_plan);
    if (!planMatch) continue;

    const asigMatch = asignaturas.find(a => a.clave_legado === item.clave_asignatura && a.plan_id === planMatch.id);
    if (!asigMatch) continue;

    const parseOrNull = (val: any) => (val !== null && val !== undefined) ? parseFloat(val) : null;
    
    const p1 = parseOrNull(item.parcial_1);
    const p2 = parseOrNull(item.parcial_2);
    const p3 = parseOrNull(item.parcial_3);
    let promParc = parseOrNull(item.promedio_calculado);

    if (promParc === null && (p1 !== null || p2 !== null || p3 !== null)) {
        let sum = 0, count = 0;
        if (p1 !== null) { sum += (p1 === -555 ? 0 : p1); count++; }
        if (p2 !== null) { sum += (p2 === -555 ? 0 : p2); count++; }
        if (p3 !== null) { sum += (p3 === -555 ? 0 : p3); count++; }
        if (count > 0) promParc = Number((sum / count).toFixed(2));
    }

    const estatus = item.estatus || (
      item.calificacion_final === null ? 'EN_CURSO' :
      item.calificacion_final >= calificacionMinima ? 'APROBADA' : 'REPROBADA'
    );

    let mappedCicloId = null;
    if (item.ciclo_legado) {
      mappedCicloId = useAppStore.getState().resolveCicloId(item.ciclo_legado, planMatch.tipo_periodo || undefined);
    }

    registrosMapeados.push({
      alumno_id: alumno.id,
      ciclo_id: mappedCicloId,
      ciclo_legado: item.ciclo_legado,
      asignatura_id: asigMatch.id,
      parcial_1: p1,
      parcial_2: p2,
      parcial_3: p3,
      promedio_calculado: promParc,
      calificacion_final: parseOrNull(item.calificacion_final),
      tipo_evaluacion: item.tipo_evaluacion || 'ORDINARIO',
      estatus: estatus,
      modificada_manualmente: false,
      observaciones: item.observaciones || 'Importado de GES 4'
    });
  }

  const registrosUnicos = new Map<string, any>();
  for (const reg of registrosMapeados) {
    const tipo = String(reg.tipo_evaluacion).trim().toUpperCase().replace(/[_\s-]+/g, ' ');
    const intento = esExtraordinario(tipo)
      ? [tipo, reg.calificacion_final, reg.parcial_1, reg.parcial_2, reg.parcial_3, reg.observaciones]
      : [tipo];
    const key = JSON.stringify([reg.alumno_id, reg.asignatura_id, reg.ciclo_id || reg.ciclo_legado, ...intento]);
    const existente = registrosUnicos.get(key);
    
    if (!existente) {
      registrosUnicos.set(key, reg);
    } else {
      const califActual = existente.calificacion_final || 0;
      const califNueva = reg.calificacion_final || 0;
      if (califNueva > califActual || (reg.estatus === 'APROBADA' && existente.estatus !== 'APROBADA')) {
        registrosUnicos.set(key, reg);
      }
    }
  }
  
  const registrosFinales = Array.from(registrosUnicos.values());

  if (registrosFinales.length === 0) {
    return { success: false, message: 'No se pudo mapear ninguna materia. Verifica que los planes y materias coincidan con el GES.' };
  }

  const planIdsImportados = [...new Set(registrosFinales.map(r => r.asignatura_id).map(asigId => {
    const asig = asignaturas.find(a => a.id === asigId);
    return asig?.plan_id;
  }).filter(Boolean))] as string[];

  return {
    success: true,
    message: 'Preparado exitosamente',
    registrosFinales,
    planIdsImportados
  };
}

export async function syncAlumnoKardex(
  alumno: { id: string; matricula: string | null; estatus: string | null },
  asignaturas: { id: string; clave_legado: string | null; plan_id: string | null }[],
  planes: { id: string; clave_legado: string | null; tipo_periodo: string | null }[],
  calificacionMinima: number = 6
): Promise<SyncKardexResult> {
  const prep = await prepKardexAlumno(alumno, asignaturas, planes, calificacionMinima);
  if (!prep.success || !prep.registrosFinales) {
    return { success: false, message: prep.message };
  }
  
  const { data: total, error } = await supabase.rpc('importar_kardex_ges_v1', {
    p_alumno: alumno.id, p_filas: prep.registrosFinales,
  });
  if (error?.code === 'PGRST202') throw new Error('La importación actualizada de kardex aún no está disponible en esta instalación.');
  if (error) throw errorOperacionAcademica(error);
  if (!Number.isInteger(total)) throw new Error('No se recibió la confirmación de la importación.');

  return {
    success: true,
    message: `Sincronizado: ${total} registros de GES 4.`,
    registrosAfectados: total,
    planesAfectados: prep.planIdsImportados?.length ?? 0
  };
}
