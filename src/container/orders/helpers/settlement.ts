import type { SaleSettlement } from 'npm-pkg-hook'

import type { OrderStatusType } from '../types'

/**
 * The financial state takes precedence over the operational status once money
 * moved back (or the order was cancelled unpaid). The operational status stays
 * available as secondary information. Colors are global theme tokens.
 */
export type SettlementDisplay = { label: string; description: string; color: string; backgroundColor: string }

export function settlementDisplay (settlement?: Pick<SaleSettlement, 'state' | 'refundPending'> | null): SettlementDisplay | null {
  switch (settlement?.state) {
    case 'FULLY_REFUNDED':
      return { label: 'DEVUELTA TOTALMENTE', description: 'Todo el importe de la mercancía fue reembolsado. La venta original se conserva en el historial.',
        color: 'var(--color-text-error)', backgroundColor: 'var(--color-primary-red-bg)' }
    case 'PARTIALLY_REFUNDED':
      return { label: 'DEVUELTA PARCIALMENTE', description: 'Parte del importe fue reembolsado; la venta sigue vigente por el resto.' +
        (settlement.refundPending ? ' Además hay un reembolso pendiente de confirmar.' : ''),
        color: 'var(--color-text-warning)', backgroundColor: 'var(--color-feedback-warning-light)' }
    case 'CANCELLED':
      return { label: 'CANCELADA', description: 'Pedido rechazado o cancelado. No cuenta como venta.',
        color: 'var(--color-text-gray-light)', backgroundColor: 'var(--color-neutral-gray-white)' }
    default:
      return settlement?.refundPending
        ? { label: 'REEMBOLSO PENDIENTE', description: 'Hay un reembolso solicitado que aún no se confirma con el proveedor.',
          color: 'var(--color-text-warning)', backgroundColor: 'var(--color-feedback-warning-light)' }
        : null
  }
}

/** Status to show: financial when relevant, otherwise the operational one. */
export function displayStatus<T extends Partial<OrderStatusType>> (operational: T | undefined, settlement?: Pick<SaleSettlement, 'state' | 'refundPending'> | null): T | Partial<OrderStatusType> | undefined {
  const financial = settlementDisplay(settlement)
  if (!financial) {return operational}
  const original = operational?.name ? ` Estado operativo original: ${operational.name}.` : ''

  return { ...operational, name: financial.label, description: financial.description + original,
    color: financial.color, backgroundColor: financial.backgroundColor }
}
