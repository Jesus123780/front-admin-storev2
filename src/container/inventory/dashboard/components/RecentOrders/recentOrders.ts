import type { StatusTone } from 'pkg-components'

/** Persisted order states (order_status_types.state). */
export const ORDER_STATE = {
  WAITING: 0,
  ACCEPT: 1,
  PROCESSING: 2,
  READY: 3,
  CONCLUDED: 4,
  REJECTED: 5
} as const

export type StatusFilterId = 'all' | 'concluded' | 'processing' | 'rejected'

/** Store status type as `getAllOrderStatusTypes` returns it (order_status_types). */
export interface OrderStatusTypeLike {
  state: number
  name: string
  priority?: number
}

const TERMINAL_STATES: readonly number[] = [ORDER_STATE.CONCLUDED, ORDER_STATE.REJECTED]

/**
 * Quick filters. The states sent come from the store's own status table, never from a fixed list:
 * «Todos» = every state the table defines; «En proceso» = every non-terminal one.
 */
export const STATUS_FILTERS: ReadonlyArray<{ value: StatusFilterId, label: string, match: (state: number) => boolean }> = [
  { value: 'all', label: 'Todos', match: () => true },
  { value: 'concluded', label: 'Concluidos', match: state => state === ORDER_STATE.CONCLUDED },
  { value: 'processing', label: 'En proceso', match: state => !TERMINAL_STATES.includes(state) },
  { value: 'rejected', label: 'Rechazados', match: state => state === ORDER_STATE.REJECTED }
]

/** Distinct, sorted states of the status table that fall under the filter (empty = nothing to ask). */
export const statesOf = (filter: StatusFilterId, types: readonly OrderStatusTypeLike[]): number[] => {
  const option = STATUS_FILTERS.find(item => item.value === filter) ?? STATUS_FILTERS[0]
  const states = new Set(types.map(type => type.state).filter(state => Number.isInteger(state) && option.match(state)))

  return [...states].sort((a, b) => a - b)
}

const TONE_BY_STATE: Record<number, StatusTone> = {
  [ORDER_STATE.WAITING]: 'pending',
  [ORDER_STATE.ACCEPT]: 'submitted',
  [ORDER_STATE.PROCESSING]: 'progress',
  [ORDER_STATE.READY]: 'submitted',
  [ORDER_STATE.CONCLUDED]: 'success',
  [ORDER_STATE.REJECTED]: 'failed'
}

const sentenceCase = (value: string): string => {
  const text = value.trim().toLocaleLowerCase('es')
  return text ? text.charAt(0).toLocaleUpperCase('es') + text.slice(1) : text
}

/**
 * Label (the store's own status name) and StatusTag tone of a persisted state. A state missing from
 * the table is shown as unknown, never as another one.
 */
export const statusTagOf = (state: number, types: readonly OrderStatusTypeLike[]): { label: string, tone: StatusTone } => {
  const type = types.find(item => item.state === state)
  if (!type || !type.name.trim()) return { label: 'Desconocido', tone: 'expired' }

  return { label: sentenceCase(type.name), tone: TONE_BY_STATE[state] ?? 'expired' }
}

/**
 * Discount description. `discountAmount` is the money discounted (from the backend); for PERCENT
 * discounts the percentage shown is that amount over the gross total, as before (display only).
 */
export const discountMetaOf = (
  row: { discountType?: string | null, discountAmount?: number | null, total: number },
  formatPercent: (value: number) => string
): { amount: number, kind: string } | null => {
  const amount = Number(row.discountAmount ?? 0)
  if (!Number.isFinite(amount) || amount <= 0) return null
  const type = String(row.discountType ?? '').toUpperCase()
  if (type === 'PERCENT') {
    return { amount, kind: row.total > 0 ? `${formatPercent((amount / row.total) * 100)} %` : 'Porcentaje' }
  }

  return { amount, kind: type === 'AMOUNT' ? 'Valor fijo' : 'Descuento' }
}

/**
 * Column set by the widget's measured width (px): the table never needs horizontal scroll.
 * - wide: Pedido · Producto · Fecha · Estado · Descuento · Total
 * - medium: Pedido (+ fecha) · Producto · Estado · Total (+ descuento)
 * - compact: Pedido (+ producto y fecha) · Estado · Total (+ descuento)
 * Pedido, estado y total se ven siempre.
 */
export type RecentOrdersLayout = 'wide' | 'medium' | 'compact'

export const layoutFor = (width: number): RecentOrdersLayout => {
  if (width >= 760) return 'wide'
  if (width >= 520) return 'medium'

  return 'compact'
}

export type RecentOrdersColumn = 'order' | 'product' | 'date' | 'status' | 'discount' | 'total'

export const COLUMNS: Record<RecentOrdersLayout, ReadonlyArray<{ id: RecentOrdersColumn, name: string, width: string, minWidth: number, justify: 'flex-start' | 'flex-end' }>> = {
  wide: [
    { id: 'order', name: 'Pedido', width: '1.15fr', minWidth: 120, justify: 'flex-start' },
    { id: 'product', name: 'Producto', width: '1.5fr', minWidth: 140, justify: 'flex-start' },
    { id: 'date', name: 'Fecha', width: '92px', minWidth: 92, justify: 'flex-start' },
    { id: 'status', name: 'Estado', width: '136px', minWidth: 136, justify: 'flex-start' },
    { id: 'discount', name: 'Descuento', width: '0.85fr', minWidth: 104, justify: 'flex-end' },
    { id: 'total', name: 'Total', width: '1fr', minWidth: 120, justify: 'flex-end' }
  ],
  medium: [
    { id: 'order', name: 'Pedido', width: '1fr', minWidth: 104, justify: 'flex-start' },
    { id: 'product', name: 'Producto', width: '1.4fr', minWidth: 112, justify: 'flex-start' },
    { id: 'status', name: 'Estado', width: '132px', minWidth: 132, justify: 'flex-start' },
    { id: 'total', name: 'Total', width: '1fr', minWidth: 120, justify: 'flex-end' }
  ],
  compact: [
    { id: 'order', name: 'Pedido', width: '1fr', minWidth: 108, justify: 'flex-start' },
    { id: 'status', name: 'Estado', width: '116px', minWidth: 116, justify: 'flex-start' },
    { id: 'total', name: 'Total', width: '1fr', minWidth: 104, justify: 'flex-end' }
  ]
}

/** «1–6 de 1.204» (or «7–12» when the backend does not count, e.g. a free-text search). */
export const rangeLabelOf = (
  pageIndex: number,
  pageSize: number,
  rows: number,
  total: number | null | undefined,
  formatCount: (value: number) => string
): string => {
  if (rows === 0) return ''
  const from = pageIndex * pageSize + 1
  const to = from + rows - 1
  const span = `${formatCount(from)}–${formatCount(to)}`

  return typeof total === 'number' ? `${span} de ${formatCount(total)}` : span
}

/** Network failure (no answer) vs. server error: both are errors, never «no sales». */
export const errorKindOf = (error: { networkError?: unknown, graphQLErrors?: readonly unknown[] } | undefined): 'network' | 'server' | null => {
  if (!error) return null
  const network = error.networkError as { statusCode?: number } | null | undefined
  if (network && typeof network.statusCode !== 'number') return 'network'

  return 'server'
}
