import type {
  GoodsReceiptBillingStatus,
  GoodsReceiptMovement,
  GoodsReceiptSort,
  GoodsReceiptStatus
} from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

export const RECEIPTS_PAGE_SIZE = 20

export const RECEIPT_STATUS: Record<GoodsReceiptStatus, { label: string, tone: StatusTone }> = {
  POSTED: { label: 'Registrada', tone: 'success' },
  REVERSED: { label: 'Revertida', tone: 'expired' }
}

/** Estado de facturación derivado en el servidor; «No aplica» no se pinta (excepción, no ruido). */
export const RECEIPT_BILLING: Record<GoodsReceiptBillingStatus, { label: string, tone: StatusTone } | null> = {
  NOT_INVOICED: { label: 'Por facturar', tone: 'pending' },
  PARTIALLY_INVOICED: { label: 'Facturación parcial', tone: 'review' },
  INVOICED: { label: 'Facturada', tone: 'submitted' },
  RETURNED: { label: 'Devuelta', tone: 'refunded' },
  NOT_APPLICABLE: null
}

export const MOVEMENT_LABEL: Record<GoodsReceiptMovement['kind'], string> = {
  RECEIPT: 'Entrada por recepción',
  REVERSAL: 'Reverso de la recepción',
  RETURN: 'Devolución al proveedor'
}

/** Columnas de la tabla que el servidor sabe ordenar. */
export const SORTABLE_COLUMNS: Record<string, GoodsReceiptSort> = {
  number: 'NUMBER',
  date: 'DATE',
  cost: 'COST'
}

/**
 * Fecha contable `AAAA-MM-DD` como fecha local. `new Date('2026-12-18')` es medianoche UTC y en Bogotá
 * se mostraría el día anterior.
 * @param value fecha contable
 * @returns fecha local o null si no es válida
 */
export const calendarDay = (value: string | null | undefined): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) {return null}
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Fecha local a `AAAA-MM-DD` (sin pasar por UTC).
 * @param date fecha local
 * @returns fecha contable
 */
export const toCalendarDay = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export interface ReceiptFilters {
  status: GoodsReceiptStatus | null
  search: string
  supplierId: string | null
  from: string | null
  to: string | null
  pendingInvoice: boolean
}

export const EMPTY_FILTERS: ReceiptFilters = {
  status: null,
  search: '',
  supplierId: null,
  from: null,
  to: null,
  pendingInvoice: false
}

/**
 * Filtros que restringen resultados (el estado es una vista, no un filtro: no habilita «Limpiar filtros»).
 * @param filters filtros actuales
 * @returns true si alguno restringe
 */
export const hasActiveFilters = (filters: ReceiptFilters): boolean =>
  filters.search.trim() !== '' || filters.supplierId !== null || filters.from !== null || filters.to !== null || filters.pendingInvoice

/**
 * Pendiente expresado para lectura rápida.
 * @param pending unidades por facturar
 * @param units unidades recibidas
 * @returns texto corto
 */
export const pendingLabel = (pending: number, units: number): string =>
  pending === 0 ? 'Sin pendientes' : pending === units ? `${pending} por facturar` : `${pending} de ${units} por facturar`
