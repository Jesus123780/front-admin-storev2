/** Movimientos que nacen de un documento: la caja no los revierte, se anulan donde se registraron. */
export const DOCUMENT_PLACE: Record<string, string> = {
  SUPPLIER_PAYMENT: 'Se anula en Compras › Cuentas por pagar',
  EXPENSE: 'Se anula en Compras › Gastos',
  EXPENSE_PAYMENT: 'Se anula en Compras › Gastos, dentro del gasto'
}

const REVERSIBLE = ['MANUAL_IN', 'MANUAL_OUT', 'EXPENSE', 'SUPPLIER_PAYMENT', 'TIP_PAYOUT', 'CASH_DROP', 'DELIVERY_PAYOUT']

/** Solo se revierte desde la caja lo que se registró en ella sin otro documento: movimientos manuales y entregas al domiciliario. */
export const canReverseMovement = (movement: { type: string, sourceDocument?: string | null }): boolean =>
  !movement.sourceDocument && REVERSIBLE.includes(movement.type)

/** Dónde se anula el movimiento, o null si no pertenece a otro documento. */
export const documentPlaceOf = (movement: { type: string, sourceDocument?: string | null }): string | null =>
  movement.sourceDocument && movement.type !== 'REVERSAL' ? DOCUMENT_PLACE[movement.sourceDocument] ?? null : null
