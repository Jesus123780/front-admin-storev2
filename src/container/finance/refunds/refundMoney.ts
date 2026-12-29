import type { SaleRefundView } from 'npm-pkg-hook'

import { formatCOP, minorText } from '../../orders/view/components/ViewOrder/helpers/order-format'

const INTEGER = /^-?\d+$/
const ZERO = BigInt(0)

/**
 * Importe en centavos recibido del servidor como texto entero.
 * @param minor - Centavos como texto (p. ej. "123400").
 * @returns BigInt exacto, o null si el valor no es un entero válido.
 */
export function parseMinor (minor: string | null | undefined): bigint | null {
  const text = typeof minor === 'string' ? minor.trim() : ''
  return INTEGER.test(text) ? BigInt(text) : null
}

/**
 * Decimal exacto ("1234.00") para FinancialLedger; null si el servidor no envió un entero.
 * @param minor - Centavos como texto.
 * @returns Decimal con dos cifras, o null.
 */
export function minorDecimal (minor: string | null | undefined): string | null {
  const value = parseMinor(minor)
  if (value === null) {return null}
  const abs = value < ZERO ? -value : value
  return `${value < ZERO ? '-' : ''}${minorText(abs)}`
}

/**
 * Importe del servidor con el formato numérico y la moneda de la tienda (centavos visibles).
 * @param minor - Centavos como texto.
 * @returns Texto formateado, o «—» si el valor no es válido.
 */
export function formatMinor (minor: string | null | undefined): string {
  const value = parseMinor(minor)
  if (value === null) {return '—'}
  const abs = value < ZERO ? -value : value
  return `${value < ZERO ? '-' : ''}${formatCOP(minorText(abs))}`
}

/** Devolución de una venta mixta: una parte en efectivo y otra por un medio electrónico, que se confirman juntas. */
export const hasElectronicLeg = (refund: Pick<SaleRefundView, 'legs' | 'cashSessionId'>): boolean =>
  refund.cashSessionId !== null && (refund.legs ?? []).some(leg => leg.paymentKind !== 'CASH')
/** Parte en efectivo de una devolución mixta, en centavos. */
export const cashLegMinor = (refund: Pick<SaleRefundView, 'legs'>): string =>
  (refund.legs ?? []).filter(leg => leg.paymentKind === 'CASH').reduce((sum, leg) => sum + BigInt(leg.amountMinor), BigInt(0)).toString()
