import { fetchAllSupabase, supabase } from '../lib/supabase';
import { detalleReporteDocente, type DetalleReporteDocente } from '../reportes/reporteDocentes';
import type { Docente, Empleado } from '../types';
import { personalService } from './personalService';

export type DocenteDirectorio = Omit<Docente, 'usuarios'> & {
  usuarios?: { id: string; activo?: boolean | null; auth_id?: string | null }[];
};

/** No consulta contraseñas ni concede permisos nuevos. La RLS sigue decidiendo el acceso. */
export async function consultarDocentesDirectorio(verCuentas: boolean): Promise<DocenteDirectorio[]> {
  const { data, error } = await fetchAllSupabase(() => supabase.from('docentes')
    .select(verCuentas ? '*, usuarios(id,activo,auth_id)' : '*').order('nombre_completo').order('id'));
  if (error) throw error;
  return data || [];
}

/** Reutiliza la autorización de la ficha y conserva en memoria solo los dos campos del reporte. */
export async function consultarDetallesReporteDocentes(docentes: readonly Docente[], signal: AbortSignal) {
  const detalles = new Map<string, DetalleReporteDocente>();
  const concurrencia = 5;
  for (let inicio = 0; inicio < docentes.length; inicio += concurrencia) {
    signal.throwIfAborted();
    await Promise.all(docentes.slice(inicio, inicio + concurrencia).map(async docente => {
      const perfil = await personalService.consultar({ tipo: 'DOCENTE', id: docente.id }, signal);
      if (!perfil) throw new Error('No se pudo consultar la ficha de Personal.');
      detalles.set(docente.id, detalleReporteDocente(perfil));
    }));
  }
  return detalles;
}

export async function consultarEmpleadosDirectorio(): Promise<Empleado[]> {
  const { data, error } = await fetchAllSupabase(() => supabase.from('empleados').select('*').order('apellido_paterno').order('id'));
  if (error) throw error;
  return data || [];
}

/** Solo identifica vínculos explícitos por persona_id; fallo o esquema anterior = desconocido. */
export async function consultarPersonasVinculadas(tabla: 'empleados' | 'docentes'): Promise<Set<string> | null> {
  try {
    const { data, error } = await fetchAllSupabase(() => supabase.from(tabla).select('id,persona_id').not('persona_id', 'is', null).order('id'));
    if (error) return null;
    return new Set((data || []).map(f => f.persona_id).filter(Boolean));
  } catch { return null; }
}
