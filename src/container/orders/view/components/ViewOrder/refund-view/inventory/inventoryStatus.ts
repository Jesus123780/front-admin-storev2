import type { StatusTone } from 'pkg-components'

import type { RefundExtraView, RefundLineView } from '../OrderRefundView'

/**
 * Resultado de auditar un reintegro contra el kardex. Solo se derivan de los datos que ya entrega
 * el backend (restockVerified, esperado y registrado, kardexVerified); no se inventan estados.
 * - verified: el RESTOCK registrado coincide con lo esperado.
 * - not-required: verificado sin reintegro esperado ni registrado (válido, p. ej. sin stock gestionado).
 * - review: el elemento no está verificado, pero la auditoría global del kardex no confirmó diferencias.
 * - discrepancy: no verificado y la auditoría del kardex confirmó diferencias.
 */
export type InventoryStatus = 'verified' | 'not-required' | 'review' | 'discrepancy'

export const STATUS_VIEW: Record<InventoryStatus, { label: string, tone: StatusTone, rank: number }> = {
  discrepancy: { label: 'Discrepancia', tone: 'failed', rank: 0 },
  review: { label: 'En revisión', tone: 'pending', rank: 1 },
  verified: { label: 'Verificado', tone: 'success', rank: 2 },
  'not-required': { label: 'Sin reintegro', tone: 'expired', rank: 3 }
}

type Evidence = Pick<RefundExtraView, 'expectedRestockedQuantity' | 'restockedQuantity' | 'restockVerified'>

export function evidenceStatus(item: Evidence, kardexVerified: boolean): InventoryStatus {
  if (!item.restockVerified) {return kardexVerified ? 'review' : 'discrepancy'}
  return item.expectedRestockedQuantity === 0 && item.restockedQuantity === 0 ? 'not-required' : 'verified'
}

/** Estado de la fila: el peor entre el producto principal y sus complementos, para que ninguna excepción quede oculta. */
export function lineStatus(line: RefundLineView, kardexVerified: boolean): InventoryStatus {
  const all = [evidenceStatus(line, kardexVerified), ...line.extras.map(extra => evidenceStatus(extra, kardexVerified))]
  if (all.every(status => status === 'not-required')) {return 'not-required'}
  return all.reduce((worst, status) => (STATUS_VIEW[status].rank < STATUS_VIEW[worst].rank ? status : worst), 'verified' as InventoryStatus)
}

/** Motivo conocido por el que no hubo reintegro. Sin datos suficientes, no se afirma ninguno. */
export function noRestockReason(item: { manageStock?: boolean | null }): string | null {
  return item.manageStock === false ? 'No maneja inventario' : null
}

/** Stock actual: «No aplica» sin inventario, «—» desconocido (nunca se interpreta como cero). */
export function stockText(item: { manageStock?: boolean | null, currentStock?: number | null }): string {
  if (item.manageStock === false) {return 'No aplica'}
  return typeof item.currentStock === 'number' && Number.isFinite(item.currentStock) ? String(item.currentStock) : '—'
}
