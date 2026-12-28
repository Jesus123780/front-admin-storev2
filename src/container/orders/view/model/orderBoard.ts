import { formatMinor } from 'exact-cart-totals'
import type { OrderBoardColumnRule } from 'npm-pkg-hook'

import type {
 OrderRecord, OrdersSort, OrderStatusType 
} from '../../types'
import {
 orderAmount, orderStatusName, parseOrderDate 
} from '../../utils/orders'

/**
 * Single presentation model of the orders board. Cards, counters, filter chips,
 * the table and the detail read orders through it, so they always agree.
 *
 * Source of truth, in order:
 *  1. `GetOrderBoardColumns` — which columns exist, their order, category
 *     (FINANCIAL / INTERNAL), kind (STATUS / DERIVED), lock and allowed targets.
 *  2. `StoreOrders.boardColumnId` — the column the backend assigns to each order
 *     (e.g. REFUNDED for a fully refunded sale whose status is still CONCLUIDA).
 *  3. Fallbacks for an older API only: `boardStatusId`, then the status by name.
 * Status names are never used as identifiers when an id is available.
 */
export type BoardColumn = OrderBoardColumnRule

export const UNCLASSIFIED_COLUMN_ID = '__unclassified__'
/** Versions replaced by a correction: neither orders nor customer refunds (the backend decides which ones). */
export const CORRECTED_COLUMN_ID = 'CORRECTED'
/** CORREGIDAS only takes space when it has sales, or while filtering by it; every other column always shows. */
export const isColumnShown = (id: string, count: number, filter: readonly string[]): boolean =>
  id !== CORRECTED_COLUMN_ID || count > 0 || filter.includes(id)
const CONCLUDED_STATE = 4
const REJECTED_STATE = 5

export interface OrderBoardMetrics {
  /** Orders in the current query (after column filters), without the versions a correction replaced. */
  total: number
  /** Orders in INTERNAL columns: still being handled operationally. */
  toManage: number
  /** Orders currently in the CONCLUIDA column (not fully refunded ones, which live in DEVUELTAS). */
  concluded: number
  /** Orders in the derived DEVUELTAS column. */
  refunded: number
  /** Versions replaced by a correction (CORREGIDAS column); not included in `total`. */
  corrected: number
  /** Orders in the RECHAZADA column. */
  rejected: number
  /** Orders with a refund requested and not yet confirmed (not counted as refunded money). */
  refundPending: number
}

/** Money of the listed orders except the versions a correction replaced (listed, but not added), in minor units (bigint): never floats. Not cash nor accounting revenue. */
export interface OrderBoardMoney {
  originalMinor: bigint
  confirmedRefundMinor: bigint
  pendingRefundMinor: bigint
  netMinor: bigint
}

export interface OrderBoardModel {
  columns: BoardColumn[]
  groups: Map<string, OrderRecord[]>
  counts: Record<string, number>
  unclassified: OrderRecord[]
  metrics: OrderBoardMetrics
  money: OrderBoardMoney
}

const toBigInt = (value: string | number | null | undefined): bigint => {
  if (value === null || value === undefined || value === '') { return BigInt(0) }
  try { return BigInt(String(value)) } catch { return BigInt(0) }
}

/** Minor units → major number for display (exact for 2-decimal currencies). */
export const minorToMajor = (value: bigint | string | null | undefined): number =>
  Number(formatMinor(typeof value === 'bigint' ? value : toBigInt(value)))

/** Column of an order, as decided by the backend; null when it is not on the board. */
export function columnIdOf (order: OrderRecord, columnIds: ReadonlySet<string>, statuses: readonly OrderStatusType[]): string | null {
  if (order.boardColumnId && columnIds.has(order.boardColumnId)) { return order.boardColumnId }
  if (order.boardColumnId) { return null }
  // Older API without boardColumnId: operational position, then the status itself.
  const board = order.boardStatusId === null || order.boardStatusId === undefined ? null : String(order.boardStatusId)
  if (board && columnIds.has(board)) { return board }
  const name = orderStatusName(order, statuses as OrderStatusType[])
  const status = statuses.find(s => s.name === name)

  return status && columnIds.has(status.idStatus) ? status.idStatus : null
}

const compareOrders = (sort: OrdersSort) => (a: OrderRecord, b: OrderRecord): number => {
  // Manual: the server's order (and the move overlay) is the order; the sort is stable.
  if (sort === 'manual') { return 0 }
  if (sort === 'amount-asc' || sort === 'amount-desc') {
    // Same amount the card and the table show (net once money went back).
    const delta = (financeOf(a).amount ?? -1) - (financeOf(b).amount ?? -1)

    return sort === 'amount-asc' ? delta : -delta
  }
  const delta = (parseOrderDate(a.createdAt)?.getTime() ?? 0) - (parseOrderDate(b.createdAt)?.getTime() ?? 0)

  return sort === 'oldest' ? delta : -delta
}

const isConcludedColumn = (column: BoardColumn) => column.kind === 'STATUS' && column.state === CONCLUDED_STATE
const isRejectedColumn = (column: BoardColumn) => column.kind === 'STATUS' && column.state === REJECTED_STATE

/**
 * Groups orders by column in ONE pass and derives every counter from the same
 * grouping. `selectedColumnIds` empty means "all columns".
 */
export function buildOrderBoard (
  orders: readonly OrderRecord[],
  columns: readonly BoardColumn[],
  statuses: readonly OrderStatusType[],
  options: { selectedColumnIds?: readonly string[]; sort?: OrdersSort } = {}
): OrderBoardModel {
  const selected = new Set(options.selectedColumnIds ?? [])
  const visibleColumns = selected.size ? columns.filter(c => selected.has(c.id)) : [...columns]
  const columnIds = new Set(columns.map(c => c.id))
  const byId = new Map(columns.map(c => [c.id, c]))
  const groups = new Map<string, OrderRecord[]>(visibleColumns.map(c => [c.id, []]))
  const unclassified: OrderRecord[] = []
  const metrics: OrderBoardMetrics = { total: 0, toManage: 0, concluded: 0, refunded: 0, corrected: 0, rejected: 0, refundPending: 0 }
  const money: OrderBoardMoney = { originalMinor: BigInt(0), confirmedRefundMinor: BigInt(0), pendingRefundMinor: BigInt(0), netMinor: BigInt(0) }

  for (const order of orders) {
    const columnId = columnIdOf(order, columnIds, statuses)
    // With a column filter, only orders of the selected columns (unclassified ones included only when unfiltered).
    if (selected.size && (!columnId || !selected.has(columnId))) { continue }
    const column = columnId ? byId.get(columnId) : undefined
    if (column) { groups.get(column.id)?.push(order) } else { unclassified.push(order) }

    if (columnId === CORRECTED_COLUMN_ID) { metrics.corrected += 1; continue }
    metrics.total += 1
    if (column?.category === 'INTERNAL') { metrics.toManage += 1 }
    if (column && isConcludedColumn(column)) { metrics.concluded += 1 }
    if (column?.kind === 'DERIVED') { metrics.refunded += 1 }
    if (column && isRejectedColumn(column)) { metrics.rejected += 1 }
    const settlement = order.settlement
    if (settlement) {
      if (settlement.refundPending) { metrics.refundPending += 1 }
      money.originalMinor += toBigInt(settlement.originalMinor)
      money.confirmedRefundMinor += toBigInt(settlement.confirmedRefundMinor)
      money.pendingRefundMinor += toBigInt(settlement.pendingRefundMinor)
      money.netMinor += toBigInt(settlement.netMinor)
    }
  }

  const compare = compareOrders(options.sort ?? 'newest')
  const counts: Record<string, number> = {}
  for (const [id, list] of groups) {
    list.sort(compare)
    counts[id] = list.length
  }
  unclassified.sort(compare)

  return { columns: visibleColumns, groups, counts, unclassified, metrics, money }
}

/** Orders of the model in display order (board order, then unclassified): what the table shows. */
export const flattenBoard = (model: OrderBoardModel): OrderRecord[] =>
  [...model.columns.flatMap(c => model.groups.get(c.id) ?? []), ...model.unclassified]

/** Counts per column over ALL orders (filter chips must not shrink when a filter is active). */
export function countByColumn (orders: readonly OrderRecord[], columns: readonly BoardColumn[], statuses: readonly OrderStatusType[]): Record<string, number> {
  const ids = new Set(columns.map(c => c.id))
  const counts: Record<string, number> = Object.fromEntries(columns.map(c => [c.id, 0]))
  for (const order of orders) {
    const id = columnIdOf(order, ids, statuses)
    if (id) { counts[id] = (counts[id] ?? 0) + 1 }
  }

  return counts
}

/** Exact totals of the server (getSalesStoreBoard) for one column. */
export interface ServerColumnCount { count: number; refundPending: number }

/**
 * Board metrics from the server totals (every sale of the filters, not only the loaded pages).
 * Same rules as buildOrderBoard: a column filter restricts them; unclassified orders count only
 * when no column filter is active.
 */
export function metricsFromCounts (
  columns: readonly BoardColumn[],
  counts: Readonly<Record<string, ServerColumnCount | undefined>>,
  unclassified: ServerColumnCount,
  selectedColumnIds: readonly string[] = []
): OrderBoardMetrics {
  const selected = new Set(selectedColumnIds)
  const metrics: OrderBoardMetrics = { total: 0, toManage: 0, concluded: 0, refunded: 0, corrected: 0, rejected: 0, refundPending: 0 }
  for (const column of columns) {
    if (selected.size && !selected.has(column.id)) { continue }
    const { count = 0, refundPending = 0 } = counts[column.id] ?? {}
    if (column.id === CORRECTED_COLUMN_ID) { metrics.corrected += count; continue }
    metrics.total += count
    metrics.refundPending += refundPending
    if (column.category === 'INTERNAL') { metrics.toManage += count }
    if (isConcludedColumn(column)) { metrics.concluded += count }
    if (column.kind === 'DERIVED') { metrics.refunded += count }
    if (isRejectedColumn(column)) { metrics.rejected += count }
  }
  if (!selected.size) {
    metrics.total += unclassified.count
    metrics.refundPending += unclassified.refundPending
  }

  return metrics
}

/** Server sort of the board for a view sort. */
export const serverSortOf = (sort: OrdersSort): 'MANUAL' | 'NEWEST' | 'OLDEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC' =>
  sort === 'manual' ? 'MANUAL' : sort === 'oldest' ? 'OLDEST' : sort === 'amount-desc' ? 'AMOUNT_DESC' : sort === 'amount-asc' ? 'AMOUNT_ASC' : 'NEWEST'

/**
 * Whether a card may be dropped from `source` into `target`. Mirrors the backend:
 *  - derived columns never receive cards; RECHAZADA cards never leave (itemsDraggable=false);
 *  - INTERNAL → INTERNAL follows the store workflow (allowedTargets; null = free);
 *  - anything touching a FINANCIAL column is allowed here and decided by the backend's
 *    financial policy, which may open an authorized flow (cancellation) instead of moving.
 */
export function canMoveBetween (source: BoardColumn | undefined, target: BoardColumn | undefined, order?: OrderRecord): boolean {
  if (!source || !target || source.id === target.id) { return false }
  if (!source.itemsDraggable || !target.acceptsDrop || target.kind === 'DERIVED') { return false }
  // The board never concludes a sale: CONCLUIDA only receives orders already concluded financially
  // (backend: FORBIDDEN_TRANSITION otherwise). Unknown financial state → let the backend decide.
  if (order && target.kind === 'STATUS' && target.state === CONCLUDED_STATE) {
    const financial = financialStateOf(order)
    if (financial !== null && financial !== CONCLUDED_STATE) { return false }
  }
  if (source.category === 'INTERNAL' && target.category === 'INTERNAL' && source.allowedTargets) {
    return source.allowedTargets.includes(target.id)
  }

  return true
}

/** Destinations for the accessible "Mover a…" menu, in board order. */
export const moveTargetsFrom = (sourceId: string, columns: readonly BoardColumn[], order?: OrderRecord): BoardColumn[] => {
  const source = columns.find(c => c.id === sourceId)

  return columns.filter(target => canMoveBetween(source, target, order))
}

/** Financial status state of the order (statusOrder = idStatus, never the board position). */
export function financialStateOf (order: OrderRecord): number | null {
  const status = order.statusOrder
  return status && typeof status === 'object' && typeof status.state === 'number' ? status.state : null
}

/** Stage card order; columns from older servers carry none (manual). */
export const sortModeOf = (rule: Pick<BoardColumn, 'sortMode'>): 'MANUAL' | 'DATE' => rule.sortMode === 'DATE' ? 'DATE' : 'MANUAL'

/** Cards can be reordered by hand only in stages that take drops and are ordered «Manual» (backend: DATE_ORDERED_COLUMN). */
export const canReorderCardsIn = (rule: BoardColumn | undefined): boolean =>
  rule?.kind === 'STATUS' && rule.acceptsDrop && sortModeOf(rule) === 'MANUAL'

/** Internal columns that can be reordered (financial and derived ones keep their place). */
export const isReorderableColumn = (column: BoardColumn): boolean => column.kind === 'STATUS' && column.category === 'INTERNAL'

/**
 * New priorities after moving an internal column: only internal statuses are sent
 * (the backend ignores financial ones and always shows them after the internal ones).
 */
export function reorderInternalColumns (columns: readonly BoardColumn[], columnId: string, toIndex: number): string[] | null {
  const internal = columns.filter(isReorderableColumn).map(c => c.id)
  const from = internal.indexOf(columnId)
  if (from < 0) { return null }
  const target = Math.max(0, Math.min(internal.length - 1, toIndex))
  if (target === from) { return null }
  const next = [...internal]
  next.splice(from, 1)
  next.splice(target, 0, columnId)

  return next
}

export type FinancialTone = 'warning' | 'danger' | 'neutral'

/** What a card / table row shows about money; null = nothing financial worth flagging. */
export interface OrderFinanceView {
  /** Amount to display as the order's current value (net once money went back). */
  amount: number | null
  label: string | null
  tone: FinancialTone | null
  /** Original / refunded breakdown, only when something was refunded. */
  originalAmount: number | null
  refundedAmount: number | null
  /** Settlement state, for consistent semantics across views. */
  state: string | null
}

/**
 * Financial reading of one order from the server settlement (never from netTotal,
 * which keeps the historical gross even after a full refund).
 */
export function financeOf (order: OrderRecord): OrderFinanceView {
  const s = order.settlement
  // Not a settled sale (or older API): merchandise after discount, never the pre-discount gross.
  const orderValue = typeof order.netTotal === 'number' && Number.isFinite(order.netTotal) ? order.netTotal : orderAmount(order)
  if (!s) { return { amount: orderValue, label: null, tone: null, originalAmount: null, refundedAmount: null, state: null } }
  const refunded = s.state === 'FULLY_REFUNDED' || s.state === 'PARTIALLY_REFUNDED'
  // Settled sale: the server's net (merchandise after discount minus confirmed refunds).
  const settled = refunded || s.state === 'PAID'
  const base = {
    amount: settled ? minorToMajor(s.netMinor) : orderValue,
    originalAmount: refunded ? minorToMajor(s.originalMinor) : null,
    refundedAmount: refunded ? minorToMajor(s.confirmedRefundMinor) : null,
    state: s.state
  }
  // Internal refund of a correction: the full amount never went back to the customer (at most the difference did).
  if (order.boardColumnId === CORRECTED_COLUMN_ID) { return { ...base, refundedAmount: null, label: 'Corregida', tone: 'neutral' } }
  if (s.state === 'FULLY_REFUNDED') { return { ...base, label: 'Devuelta totalmente', tone: 'danger' } }
  if (s.state === 'PARTIALLY_REFUNDED') {
    return { ...base, label: s.refundPending ? 'Devuelta parcialmente · reembolso pendiente' : 'Devuelta parcialmente', tone: 'warning' }
  }
  if (s.state === 'CANCELLED') { return { ...base, label: 'Cancelada sin cobro', tone: 'neutral' } }
  if (s.refundPending) { return { ...base, label: 'Reembolso pendiente', tone: 'warning' } }

  return { ...base, label: null, tone: null }
}

export type FinancialStanding = 'PAID' | 'UNPAID' | 'PARTIALLY_REFUNDED' | 'FULLY_REFUNDED' | 'CORRECTED' | 'CANCELLED'

/** Financial dimension of an order, independent from its operational stage (always shown on cards and rows). */
export interface FinancialBadge {
  standing: FinancialStanding
  label: string
  tone: 'success' | 'neutral' | 'warning' | 'danger'
  /** A refund requested and not yet confirmed (money still not returned). */
  refundPending: boolean
}

const STANDING_BADGE: Record<FinancialStanding, Pick<FinancialBadge, 'label' | 'tone'>> = {
  PAID: { label: 'Cobrada', tone: 'success' },
  UNPAID: { label: 'Por cobrar', tone: 'neutral' },
  PARTIALLY_REFUNDED: { label: 'Devuelta parcial', tone: 'warning' },
  FULLY_REFUNDED: { label: 'Devuelta', tone: 'danger' },
  CORRECTED: { label: 'Corregida', tone: 'neutral' },
  CANCELLED: { label: 'Rechazada', tone: 'danger' }
}

/**
 * Settlement of the server first (it already knows refunds); without it (older API) the financial
 * status (`statusOrder`, never the board position). null when nothing reliable is known.
 */
export function financialBadgeOf (order: OrderRecord): FinancialBadge | null {
  const settlement = order.settlement
  let standing: FinancialStanding | null = null
  if (order.boardColumnId === CORRECTED_COLUMN_ID) {
    standing = 'CORRECTED'
  } else if (settlement?.state && settlement.state in STANDING_BADGE) {
    standing = settlement.state as FinancialStanding
  } else {
    const state = financialStateOf(order)
    standing = state === CONCLUDED_STATE ? 'PAID' : state === REJECTED_STATE ? 'CANCELLED' : state === null ? null : 'UNPAID'
  }
  if (!standing) { return null }

  return { standing, ...STANDING_BADGE[standing], refundPending: settlement?.refundPending === true }
}

/** Columns of each region of the board: the store's operational flow and the system-controlled financial lanes. */
export function splitBoardColumns (columns: readonly BoardColumn[]): { operational: BoardColumn[]; financial: BoardColumn[] } {
  const operational: BoardColumn[] = []
  const financial: BoardColumn[] = []
  for (const column of columns) { (column.category === 'FINANCIAL' ? financial : operational).push(column) }

  return { operational, financial }
}

/** CONCLUIDA lane: paid sales that are in no operational stage (same rule as the backend). */
export const isConcludedLane = (column: Pick<BoardColumn, 'kind' | 'state'>): boolean => column.kind === 'STATUS' && column.state === CONCLUDED_STATE
export const isRejectedLane = (column: Pick<BoardColumn, 'kind' | 'state'>): boolean => column.kind === 'STATUS' && column.state === REJECTED_STATE
