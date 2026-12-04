export const SELECT_RECIBO_COLUMNAS =
  'id, folio, fecha_recibo, fecha_pago, alumno_id, ciclo_id, total, forma_pago, banco, estatus, uso_saldo_a_favor, requiere_factura, estatus_factura, folio_fiscal' as const;

export const SELECT_RECIBO_DETALLE_COLUMNAS =
  'id, recibo_id, cantidad, concepto, costo_unitario, subtotal, indice_concepto_plan, observaciones' as const;

export const SELECT_RECIBO_CON_DETALLES =
  `${SELECT_RECIBO_COLUMNAS}, recibos_detalles(${SELECT_RECIBO_DETALLE_COLUMNAS})` as const;

export interface FiltrosConsultaRecibos {
  cicloId: string;
  searchTerm: string;
  filterStartDate: string;
  filterEndDate: string;
  filterMetodoPago: string;
  filterStartFolio: string;
  filterEndFolio: string;
  filterFactura: boolean;
}

export type BusquedaReciboInterpretada =
  | { tipo: 'vacio' }
  | { tipo: 'fecha'; fecha: string }
  | { tipo: 'rango_fecha'; desde: string; hasta: string }
  | { tipo: 'folio'; folio: number }
  | { tipo: 'folio_o_anio'; folio: number; desde: string; hasta: string }
  | { tipo: 'nombre'; texto: string };

export type ResolucionAlumnosBusqueda =
  | { modo: 'ninguno' }
  | { modo: 'vacio' }
  | { modo: 'ids'; ids: string[] }
  | { modo: 'ilike'; patron: string };

const MAX_IDS_IN_QUERY = 120;

export function normalizarTextoRecibo(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function ultimoDiaDelMes(anio: number, mes: number): string {
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}`;
}

export function interpretarBusquedaRecibo(terminoRaw: string): BusquedaReciboInterpretada {
  const termino = terminoRaw.trim();
  if (!termino) return { tipo: 'vacio' };

  if (/^\d{4}-\d{2}-\d{2}$/.test(termino)) {
    return { tipo: 'fecha', fecha: termino };
  }

  const matchMx = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(termino);
  if (matchMx) {
    return { tipo: 'fecha', fecha: `${matchMx[3]}-${matchMx[2]}-${matchMx[1]}` };
  }

  const matchAnioMes = /^(\d{4})-(\d{2})$/.exec(termino);
  if (matchAnioMes) {
    const anio = Number(matchAnioMes[1]);
    const mes = Number(matchAnioMes[2]);
    if (mes >= 1 && mes <= 12) {
      return {
        tipo: 'rango_fecha',
        desde: `${matchAnioMes[1]}-${matchAnioMes[2]}-01`,
        hasta: ultimoDiaDelMes(anio, mes),
      };
    }
  }

  if (/^\d+$/.test(termino)) {
    const numero = Number(termino);
    if (termino.length === 4 && numero >= 2000 && numero <= 2100) {
      return {
        tipo: 'folio_o_anio',
        folio: numero,
        desde: `${termino}-01-01`,
        hasta: `${termino}-12-31`,
      };
    }
    return { tipo: 'folio', folio: numero };
  }

  return { tipo: 'nombre', texto: termino };
}

export function resolverFiltroAlumnosBusqueda(
  busqueda: BusquedaReciboInterpretada,
  alumnosCatalogo: readonly { id: string; nombre_completo: string }[],
): ResolucionAlumnosBusqueda {
  if (busqueda.tipo !== 'nombre') return { modo: 'ninguno' };
  const patronSeguro = busqueda.texto.replace(/[%_]/g, c => `\\${c}`);
  if (alumnosCatalogo.length === 0) {
    return { modo: 'ilike', patron: patronSeguro };
  }

  const objetivo = normalizarTextoRecibo(busqueda.texto);
  const ids = alumnosCatalogo
    .filter(a => normalizarTextoRecibo(a.nombre_completo || '').includes(objetivo))
    .map(a => a.id);

  if (ids.length === 0) return { modo: 'vacio' };
  if (ids.length <= MAX_IDS_IN_QUERY) return { modo: 'ids', ids };
  return { modo: 'ilike', patron: patronSeguro };
}
