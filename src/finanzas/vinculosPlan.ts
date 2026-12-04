export const SELECT_DETALLES_PLAN_FINANCIERO =
  'id, plan_id, indice_concepto, concepto, fecha_vencimiento, cantidad, estatus' as const;

export const SELECT_VISTA_PLAN_CON_DETALLES =
  `*, detalles:planes_pago_detalles(${SELECT_DETALLES_PLAN_FINANCIERO})` as const;

export const SELECT_VINCULOS_PLAN =
  'indice_concepto, importe, detalle:recibos_detalles!inner(recibo:recibos!inner(folio, estatus))' as const;

export const INTERVALO_REFRESCO_FOCO_MS = 45_000;

interface ReciboVinculoRaw {
  folio?: number | string | null;
  estatus?: string | null;
}

interface DetalleVinculoRaw {
  recibo?: ReciboVinculoRaw | ReciboVinculoRaw[] | null;
}

export interface FilaVinculoPlanRaw {
  indice_concepto: number | string;
  importe: number | string;
  detalle?: DetalleVinculoRaw | DetalleVinculoRaw[] | null;
}

export interface EventoRealtimePlanPayload {
  table?: string | null;
  new?: { id?: string | null; plan_id?: string | null } | null;
  old?: { id?: string | null; plan_id?: string | null } | null;
}

/**
 * Mapea los vínculos activos de un plan devueltos por una única consulta embebida
 * (`planes_pago_vinculos_recibo` -> `recibos_detalles` -> `recibos`).
 */
export function mapearVinculosPlan(
  filas: readonly FilaVinculoPlanRaw[] | null | undefined,
): Record<number, Array<{ folio: string; importe: number }>> {
  const porIndice: Record<number, Array<{ folio: string; importe: number }>> = {};
  if (!filas?.length) return porIndice;

  for (const fila of filas) {
    const detalle = Array.isArray(fila.detalle) ? fila.detalle[0] : fila.detalle;
    const recibo = Array.isArray(detalle?.recibo) ? detalle.recibo[0] : detalle?.recibo;
    if (!recibo || recibo.estatus !== 'ACTIVO' || recibo.folio == null) continue;
    const indice = Number(fila.indice_concepto);
    if (!Number.isFinite(indice)) continue;
    (porIndice[indice] ||= []).push({
      folio: String(recibo.folio),
      importe: Number(fila.importe),
    });
  }

  return porIndice;
}

/**
 * Determina si un evento Realtime de tablas financieras afecta al plan actualmente visible.
 * Evita recargar planes y vínculos cuando otro usuario edita un plan distinto en segundo plano.
 */
export function debeRefrescarPlanPorEvento(
  payload: EventoRealtimePlanPayload | null | undefined,
  planVisibleId: string,
): string | null {
  if (!planVisibleId) return null;
  const eventoPlanId =
    payload?.new?.plan_id ||
    payload?.old?.plan_id ||
    (payload?.table === 'planes_pago' ? payload?.new?.id || payload?.old?.id : null);

  if (!eventoPlanId) return null;
  return eventoPlanId === planVisibleId ? planVisibleId : null;
}

/**
 * Controla un tiempo mínimo de enfriamiento entre recargas disparadas al volver a enfocar la pestaña.
 */
export function debeRefrescarPorFoco(
  ultimoRefrescoMs: number,
  ahoraMs: number,
  intervaloMinMs: number = INTERVALO_REFRESCO_FOCO_MS,
): boolean {
  if (ultimoRefrescoMs <= 0) return true;
  return ahoraMs - ultimoRefrescoMs >= intervaloMinMs;
}
