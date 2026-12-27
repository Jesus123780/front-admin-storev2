import type {
  CatalogExtra, CorrectionDraftInput, CorrectionSale, Disposition, Rounding
} from './types'

/** Línea en edición. `lineId` null: se está agregando y se cobra al precio de hoy. */
export interface EditLine {
  key: string
  lineId: string | null
  productId: string
  name: string
  /** Unidades vendidas; tope de una línea que ya estaba. */
  sold: number
  quantity: number
  free: boolean
  /** `sold`: cuántos traía la venta; sin él, se está agregando. */
  extras: Array<CatalogExtra & { quantity: number, sold?: number }>
  removed: Disposition
}
export interface EditState { lines: EditLine[], discountType: 'PERCENT' | 'AMOUNT', discountValue: string }

export const MAX_ADDED_UNITS = 1000

export const editStateOf = (sale: CorrectionSale): EditState => ({
  lines: sale.lines.map(line => ({ key: line.lineId, lineId: line.lineId, productId: line.productId, name: line.name, sold: line.quantity, quantity: line.quantity, free: line.free, extras: line.extras.map(extra => ({ ...extra, sold: extra.quantity })), removed: 'RESTOCK' })),
  discountType: sale.discountType ?? 'PERCENT', discountValue: sale.discountValue ? String(sale.discountValue) : ''
})

const extrasOf = (line: EditLine) => line.extras.filter(extra => extra.quantity > 0).map(({ extraId, quantity }) => ({ extraId, quantity }))

/** Describe la venta completa, como exige el servidor: cada línea original queda en `kept` o en `removed`. */
export function contentDraft ({ lines, discountType, discountValue }: EditState, rounding: Rounding | null, externalReference: string | null = null): CorrectionDraftInput {
  const value = Number(discountValue || 0)

  return {
    kind: 'CONTENT',
    kept: lines.filter(line => line.lineId !== null && line.quantity > 0).map(line => ({ lineId: line.lineId!, quantity: line.quantity, free: line.free, extras: extrasOf(line), removed: line.removed })),
    removed: lines.filter(line => line.lineId !== null && line.quantity === 0).map(line => ({ lineId: line.lineId!, removed: line.removed })),
    added: lines.filter(line => line.lineId === null && line.quantity > 0).map(line => ({ productId: line.productId, quantity: line.quantity, free: line.free, extras: extrasOf(line) })),
    discount: value > 0 ? { type: discountType, value } : null, rounding, externalReference
  }
}

/** ¿Cambió algo frente a la venta cobrada? Sin cambios no se pide vista previa. */
export const contentChanged = (sale: CorrectionSale, state: EditState): boolean =>
  JSON.stringify(contentDraft(state, null)) !== JSON.stringify(contentDraft(editStateOf(sale), null))

/** Por qué el borrador todavía no se puede calcular; null si está completo. */
export function draftProblem ({ lines, discountType, discountValue }: EditState): string | null {
  if (!lines.some(line => line.quantity > 0)) {return 'La venta quedaría sin productos. Para anularla usa «Cancelar venta».'}
  if (discountType === 'PERCENT' && Number(discountValue || 0) > 100) {return 'El descuento no puede pasar de 100 %.'}
  return null
}

/**
 * Caja desde la que se corrige: la de la venta si sigue abierta y es propia; si no, la que eligió el operador o la única
 * que tiene abierta.
 */
export function correctionDrawer (sale: CorrectionSale, chosen: string | null): string | null {
  const ids = sale.ownSessions.map(session => session.id)
  if (sale.sessionId !== null && ids.includes(sale.sessionId)) {return sale.sessionId}
  if (chosen !== null && ids.includes(chosen)) {return chosen}
  return ids.length === 1 ? ids[0] : null
}
