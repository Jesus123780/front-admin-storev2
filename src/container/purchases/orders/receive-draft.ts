import type { PurchaseOrder } from 'npm-pkg-hook'

import { toMinor } from '../invoices/invoice-format'
import { fromMinor, normalizeAmount } from '../payables/allocation'

/** Fila editable de la recepción: lo que llega hoy de una línea de la orden. */
export interface ReceiveRow {
  lineId: string
  unitId: string
  unitType: 'PRODUCT' | 'EXTRA'
  name: string
  ordered: number
  receivedBefore: number
  pending: number
  /** Texto tal como lo escribe el comerciante. */
  qty: string
  unitCost: string
  lotCode: string
  expiresAt: string
}

export interface ReceiveRowCheck {
  qty: number
  qtyError: string | null
  costMinor: bigint | null
  costError: string | null
  /** Costo de lo que llega hoy en centavos (null si falta un dato). */
  lineMinor: bigint | null
}

export interface ReceiveSummary {
  checks: ReceiveRowCheck[]
  units: number
  products: number
  valueMinor: bigint
  pendingAfter: number
  valid: boolean
  /** Primer motivo que impide registrar, en lenguaje del comerciante. */
  blocker: string | null
}

/** Solo líneas con pendiente; por defecto llega todo lo que falta al costo de la orden. */
export const rowsFromOrder = (order: PurchaseOrder): ReceiveRow[] => order.lines
  .filter(line => line.qtyOrdered > line.qtyReceived)
  .map(line => ({
    lineId: line.id,
    unitId: line.unitId,
    unitType: line.unitType,
    name: line.unitName ?? 'Producto sin nombre',
    ordered: line.qtyOrdered,
    receivedBefore: line.qtyReceived,
    pending: line.qtyOrdered - line.qtyReceived,
    qty: String(line.qtyOrdered - line.qtyReceived),
    unitCost: line.unitPrice,
    lotCode: '',
    expiresAt: ''
  }))

/**
 * Valida una fila. La cantidad es entera entre 0 y lo pendiente (el servidor rechaza recibir de más).
 * El costo admite coma o punto para centavos y máximo dos decimales: «4.000» se rechaza para no
 * confundir el separador de miles con centavos (se leería como $4).
 * @param row
 * @returns Resultado de la fila.
 */
export const checkRow = (row: ReceiveRow): ReceiveRowCheck => {
  const text = row.qty.trim()
  const qty = /^\d+$/.test(text) ? Number(text) : Number.NaN
  const qtyError = text === '' || Number.isNaN(qty) ? 'Escribe un número entero (0 si no llegó)'
    : qty > row.pending ? `Máximo ${row.pending}: es lo que falta por recibir`
      : null
  if (qtyError || qty === 0) {return { qty: Number.isNaN(qty) ? 0 : qty, qtyError, costMinor: null, costError: null, lineMinor: null }}
  const costText = normalizeAmount(row.unitCost)
  const costMinor = costText === '' ? null : toMinor(costText)
  const costError = costText === '' ? 'Escribe el costo de cada unidad'
    : costText.startsWith('-') || (costMinor !== null && costMinor < BigInt(0)) ? 'El costo no puede ser negativo'
      : costMinor === null && /^\.|\.$/.test(costText) ? 'Escribe el número completo, p. ej. 4000 o 4000,50'
        : costMinor === null ? 'Sin puntos de miles; coma solo para centavos'
          : null
  return { qty, qtyError, costMinor: costError ? null : costMinor, costError, lineMinor: costError || costMinor === null ? null : costMinor * BigInt(qty) }
}

export const summarize = (rows: readonly ReceiveRow[]): ReceiveSummary => {
  const checks = rows.map(checkRow)
  const receiving = checks.filter(check => check.qty > 0 && !check.qtyError)
  const units = receiving.reduce((sum, check) => sum + check.qty, 0)
  const valueMinor = receiving.reduce((sum, check) => sum + (check.lineMinor ?? BigInt(0)), BigInt(0))
  const pendingAfter = rows.reduce((sum, row, index) => sum + Math.max(0, row.pending - (checks[index].qtyError ? 0 : checks[index].qty)), 0)
  const firstError = checks.find(check => check.qtyError || check.costError)
  const blocker = firstError ? 'Revisa las cantidades y costos marcados en rojo.'
    : units === 0 ? 'Escribe cuántas unidades llegaron de al menos un producto.'
      : null
  return { checks, units, products: receiving.length, valueMinor, pendingAfter, valid: blocker === null, blocker }
}

/** Datos para el servidor: solo lo que llega hoy, con el costo normalizado a dos decimales. */
export const toReceiptLines = (rows: readonly ReceiveRow[], checks: readonly ReceiveRowCheck[]) => rows.flatMap((row, index) => {
  const check = checks[index]
  if (check.qty <= 0 || check.costMinor === null) {return []}
  return [{
    purchaseOrderLineId: row.lineId,
    unitType: row.unitType,
    unitId: row.unitId,
    qty: check.qty,
    unitCost: fromMinor(check.costMinor),
    lotCode: row.lotCode.trim() || null,
    expiresAt: row.expiresAt || null
  }]
})
