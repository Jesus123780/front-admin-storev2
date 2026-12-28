import type { RefundOrderSummaryView } from '../OrderRefundView'

export type CommercialStatus = RefundOrderSummaryView['commercialStatus']
export type VisibleStatus = Exclude<CommercialStatus, 'NOT_REFUNDED'>

export type StatusPresentation = {
  /** Qué ocurrió con el dinero de la mercancía. No repite la etiqueta de estado del encabezado. */
  title: string
  description: string
  icon: string
}

export const STATUS: Record<VisibleStatus, StatusPresentation> = {
  FULLY_REFUNDED: {
    title: 'Reembolso total de la mercancía',
    description: 'Se devolvió todo el importe de la mercancía. La venta original se conserva en el historial.',
    icon: 'IconRefund'
  },
  PARTIALLY_REFUNDED: {
    title: 'Reembolso parcial de la mercancía',
    description: 'Se devolvió una parte; la venta sigue vigente por el resto.',
    icon: 'IconRefund'
  },
  REFUND_PENDING: {
    title: 'Reembolso pendiente de confirmación',
    description: 'Hay una solicitud sin confirmar. Su importe todavía no se descuenta del neto.',
    icon: 'IconWallet'
  },
  REVIEW_REQUIRED: {
    title: 'Reembolso en revisión',
    description: 'Hay diferencias en las evidencias de la operación que requieren validación.',
    icon: 'IconWarning'
  }
}

/** Versión que una corrección reemplazó: la devolución total es interna; los indicadores cuentan la venta una sola vez. */
export const correctedStatus = (replacedBy: string | null): StatusPresentation => ({
  title: replacedBy !== null ? `Venta corregida en ${replacedBy}` : 'Venta corregida',
  description: 'No es una devolución de la venta: se registró de nuevo con lo correcto y cuenta una sola vez. En caja solo cambia la diferencia, si la hubo.',
  icon: 'IconEdit'
})

export function readMinor(value: string | null | undefined): bigint | null {
  return typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value) ? BigInt(value) : null
}

/** Porcentaje con un decimal de `part` sobre `total`; null si los datos no permiten afirmarlo. */
export function minorShare(totalRaw: string, partRaw: string): number | null {
  const total = readMinor(totalRaw)
  const part = readMinor(partRaw)
  if (total === null || part === null || total <= BigInt(0) || part > total) {return null}
  // BigInt evita pérdida de precisión con importes grandes.
  return Number((part * BigInt(1000)) / total) / 10
}

export type RefundCheck = { id: string, valid: boolean, label: string, hint: string }

export function refundChecks(summary: RefundOrderSummaryView): RefundCheck[] {
  const requiresRestock = summary.lines.some(line =>
    line.expectedRestockedQuantity > 0 ||
    line.extras.some(extra => extra.expectedRestockedQuantity > 0)
  )
  return [
    {
      id: 'payments',
      valid: summary.verified,
      label: summary.verified ? 'Pagos conciliados' : 'Revisar evidencia de pagos',
      hint: summary.verified
        ? 'Los reembolsos confirmados coinciden con los movimientos de dinero de la venta.'
        : 'Hay diferencias entre los reembolsos y los movimientos de dinero registrados.'
    },
    {
      id: 'kardex',
      valid: summary.kardexVerified,
      label: summary.kardexVerified
        ? requiresRestock ? 'Reposición conciliada' : 'Sin reposición requerida'
        : 'Revisar movimientos de stock',
      hint: summary.kardexVerified
        ? requiresRestock
          ? 'Las unidades devueltas al inventario coinciden con los movimientos RESTOCK del kardex.'
          : 'La mercancía devuelta no maneja inventario o no debía reintegrarse.'
        : 'Los movimientos RESTOCK del kardex no coinciden con lo esperado. No ajustes a mano sin revisar.'
    }
  ]
}
