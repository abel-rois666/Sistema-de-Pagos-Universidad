import { supabase, fetchAllSupabase } from '../lib/supabase';
import type { Recibo, ReciboDetalle } from '../types';
import {
  SELECT_RECIBO_COLUMNAS,
  SELECT_RECIBO_DETALLE_COLUMNAS,
  SELECT_RECIBO_CON_DETALLES,
  interpretarBusquedaRecibo,
  resolverFiltroAlumnosBusqueda,
  type BusquedaReciboInterpretada,
  type FiltrosConsultaRecibos,
  type ResolucionAlumnosBusqueda,
} from './filtrosRecibos';

export {
  SELECT_RECIBO_COLUMNAS,
  SELECT_RECIBO_DETALLE_COLUMNAS,
  SELECT_RECIBO_CON_DETALLES,
  interpretarBusquedaRecibo,
  resolverFiltroAlumnosBusqueda,
  type BusquedaReciboInterpretada,
  type FiltrosConsultaRecibos,
  type ResolucionAlumnosBusqueda,
};

export type ReciboPaginadoRaw = Recibo & { recibos_detalles: ReciboDetalle[] };

function aplicarFiltrosConsulta(
  query: any,
  filtros: FiltrosConsultaRecibos,
  busqueda: BusquedaReciboInterpretada,
  resolucion: ResolucionAlumnosBusqueda,
) {
  let q = query;

  if (filtros.cicloId) {
    q = q.eq('ciclo_id', filtros.cicloId);
  }
  if (filtros.filterFactura) {
    q = q.eq('requiere_factura', true).or('estatus_factura.is.null,estatus_factura.neq.FACTURADO');
  }
  if (filtros.filterStartDate) {
    q = q.gte('fecha_recibo', filtros.filterStartDate);
  }
  if (filtros.filterEndDate) {
    q = q.lte('fecha_recibo', filtros.filterEndDate);
  }
  if (filtros.filterMetodoPago) {
    q = q.eq('forma_pago', filtros.filterMetodoPago);
  }
  if (filtros.filterStartFolio) {
    const n = Number(filtros.filterStartFolio);
    if (Number.isFinite(n)) q = q.gte('folio', n);
  }
  if (filtros.filterEndFolio) {
    const n = Number(filtros.filterEndFolio);
    if (Number.isFinite(n)) q = q.lte('folio', n);
  }

  if (busqueda.tipo === 'fecha') {
    q = q.eq('fecha_recibo', busqueda.fecha);
  } else if (busqueda.tipo === 'rango_fecha') {
    q = q.gte('fecha_recibo', busqueda.desde).lte('fecha_recibo', busqueda.hasta);
  } else if (busqueda.tipo === 'folio') {
    q = q.eq('folio', busqueda.folio);
  } else if (busqueda.tipo === 'folio_o_anio') {
    q = q.or(
      `folio.eq.${busqueda.folio},and(fecha_recibo.gte.${busqueda.desde},fecha_recibo.lte.${busqueda.hasta})`,
    );
  } else if (resolucion.modo === 'ids') {
    q = q.in('alumno_id', resolucion.ids);
  } else if (resolucion.modo === 'ilike') {
    q = q.ilike('alumnos.nombre_completo', `%${resolucion.patron}%`);
  }

  return q;
}

export async function consultarRecibosPaginados(
  filtros: FiltrosConsultaRecibos,
  pagina: number,
  tamanoPagina: number,
  alumnosCatalogo: readonly { id: string; nombre_completo: string }[],
  signal?: AbortSignal,
): Promise<{ recibos: ReciboPaginadoRaw[]; total: number }> {
  const busqueda = interpretarBusquedaRecibo(filtros.searchTerm);
  const resolucion = resolverFiltroAlumnosBusqueda(busqueda, alumnosCatalogo);
  if (resolucion.modo === 'vacio') {
    return { recibos: [], total: 0 };
  }

  const selectCols =
    resolucion.modo === 'ilike'
      ? `${SELECT_RECIBO_CON_DETALLES}, alumnos!inner(id)`
      : SELECT_RECIBO_CON_DETALLES;

  const inicio = Math.max(0, (pagina - 1) * tamanoPagina);
  const fin = inicio + tamanoPagina - 1;

  let q = supabase
    .from('recibos')
    .select(selectCols, { count: 'exact' });
  q = aplicarFiltrosConsulta(q, filtros, busqueda, resolucion)
    .order('folio', { ascending: false })
    .order('id')
    .range(inicio, fin);

  if (signal) q = q.abortSignal(signal);
  const { data, error, count } = await q;
  if (error) throw error;

  const recibos = ((data || []) as any[]).map(item => ({
    ...item,
    recibos_detalles: Array.isArray(item.recibos_detalles) ? item.recibos_detalles : [],
  })) as ReciboPaginadoRaw[];

  return { recibos, total: count || 0 };
}

export async function consultarIdsRecibosFiltrados(
  filtros: FiltrosConsultaRecibos,
  alumnosCatalogo: readonly { id: string; nombre_completo: string }[],
  signal?: AbortSignal,
): Promise<string[]> {
  const busqueda = interpretarBusquedaRecibo(filtros.searchTerm);
  const resolucion = resolverFiltroAlumnosBusqueda(busqueda, alumnosCatalogo);
  if (resolucion.modo === 'vacio') return [];

  const selectCols = resolucion.modo === 'ilike' ? 'id, alumnos!inner(id)' : 'id';
  const { data, error } = await fetchAllSupabase(() => {
    let q = supabase.from('recibos').select(selectCols);
    q = aplicarFiltrosConsulta(q, filtros, busqueda, resolucion)
      .order('folio', { ascending: false })
      .order('id');
    return signal ? q.abortSignal(signal) : q;
  });

  if (error) throw error;
  return ((data || []) as Array<{ id: string }>).map(item => item.id);
}

export async function consultarRecibosParaExportar(
  filtros: FiltrosConsultaRecibos,
  alumnosCatalogo: readonly { id: string; nombre_completo: string }[],
  limite?: number,
  signal?: AbortSignal,
): Promise<ReciboPaginadoRaw[]> {
  const busqueda = interpretarBusquedaRecibo(filtros.searchTerm);
  const resolucion = resolverFiltroAlumnosBusqueda(busqueda, alumnosCatalogo);
  if (resolucion.modo === 'vacio') return [];

  const selectCols =
    resolucion.modo === 'ilike'
      ? `${SELECT_RECIBO_CON_DETALLES}, alumnos!inner(id)`
      : SELECT_RECIBO_CON_DETALLES;

  if (limite && limite > 0) {
    let q = supabase.from('recibos').select(selectCols);
    q = aplicarFiltrosConsulta(q, filtros, busqueda, resolucion)
      .order('folio', { ascending: false })
      .order('id')
      .limit(limite);
    if (signal) q = q.abortSignal(signal);
    const { data, error } = await q;
    if (error) throw error;
    return ((data || []) as any[]).map(item => ({
      ...item,
      recibos_detalles: Array.isArray(item.recibos_detalles) ? item.recibos_detalles : [],
    })) as ReciboPaginadoRaw[];
  }

  const { data, error } = await fetchAllSupabase(() => {
    let q = supabase.from('recibos').select(selectCols);
    q = aplicarFiltrosConsulta(q, filtros, busqueda, resolucion)
      .order('folio', { ascending: false })
      .order('id');
    return signal ? q.abortSignal(signal) : q;
  }, 500);

  if (error) throw error;
  return ((data || []) as any[]).map(item => ({
    ...item,
    recibos_detalles: Array.isArray(item.recibos_detalles) ? item.recibos_detalles : [],
  })) as ReciboPaginadoRaw[];
}

export async function consultarRecibosPorIds(
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<ReciboPaginadoRaw[]> {
  if (ids.length === 0) return [];
  const resultados: ReciboPaginadoRaw[] = [];
  const CHUNK = 100;

  for (let i = 0; i < ids.length; i += CHUNK) {
    const lote = ids.slice(i, i + CHUNK);
    let q = supabase
      .from('recibos')
      .select(SELECT_RECIBO_CON_DETALLES)
      .in('id', lote)
      .order('folio', { ascending: false })
      .order('id');
    if (signal) q = q.abortSignal(signal);
    const { data, error } = await q;
    if (error) throw error;
    for (const item of (data || []) as any[]) {
      resultados.push({
        ...item,
        recibos_detalles: Array.isArray(item.recibos_detalles) ? item.recibos_detalles : [],
      });
    }
  }

  return resultados;
}
