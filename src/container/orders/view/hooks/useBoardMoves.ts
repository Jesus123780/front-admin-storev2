'use client'

import { type OrderBoardColumnRule,OrderBoardMoveError } from 'npm-pkg-hook'
import {
 useCallback, useEffect, useMemo, useRef, useState 
} from 'react'

import type { OrderRecord } from '../../types'
import { canMoveBetween } from '../model/orderBoard'

type Notify = (title: string, description: string, tone: 'success' | 'warning' | 'error') => void
type MoveResult = { data?: { toStatusId?: string | null, toStatusName?: string | null } | null }

export interface BoardMovesDeps {
  columns: readonly OrderBoardColumnRule[]
  /** Orders as the server last returned them (no overlay). */
  serverOrders: readonly OrderRecord[]
  /** True while a list query is in flight (any source: refetch, variables, polling). */
  fetching: boolean
  moveOrder: (input: { pCodeRef: string, expectedStatusId: string, toStatusId: string, abovePCodeRef?: string | null, belowPCodeRef?: string | null }) => Promise<MoveResult>
  /** Writes the confirmed position into the normalized cache; false when the entity is not normalized. */
  writeBoardPosition: (order: OrderRecord | undefined, columnId: string) => boolean
  refetchOrders: () => unknown
  refetchColumns: () => unknown
  notify: Notify
  /** Backend asked for an authorized financial flow instead of a plain move. */
  onRequiresCancellation: (kind: 'PAID' | 'UNPAID', code: string) => void
  /** Called after a successful move (e.g. to restore keyboard focus). */
  onMoved?: (code: string) => void
  /** Injectable clock for tests. */
  now?: () => number
}

const WORKFLOW_CODES = new Set(['WORKFLOW_STATUS_LOCKED', 'WORKFLOW_TRANSITION_NOT_ALLOWED'])

/** Manual position («Orden manual»): the cards right above and right below the dropped one. */
export interface BoardPosition { above: string | null, below: string | null }
type Placement = BoardPosition & { at: number | null }

/** Puts each placed card next to its neighbour; columns keep the array order (stable grouping). */
function applyPlacements (orders: OrderRecord[], placements: ReadonlyMap<string, Placement>): OrderRecord[] {
  let result = orders
  for (const [code, placement] of placements) {
    const card = result.find(o => o.pCodeRef === code)
    if (!card) { continue }
    const rest = result.filter(o => o !== card)
    const above = placement.above ? rest.findIndex(o => o.pCodeRef === placement.above) : -1
    const below = placement.below ? rest.findIndex(o => o.pCodeRef === placement.below) : -1
    const at = above >= 0 ? above + 1 : below >= 0 ? below : -1
    if (at < 0) { continue }
    result = [...rest.slice(0, at), card, ...rest.slice(at)]
  }
  return result
}

/** Whether `orders` already shows the card right below `above` or right above `below` in its column. */
function isPlaced (orders: readonly OrderRecord[], code: string, placement: BoardPosition): boolean {
  const card = orders.find(o => o.pCodeRef === code)
  if (!card) { return false }
  const column = orders.filter(o => o.boardColumnId === card.boardColumnId)
  const at = column.indexOf(card)
  if (!placement.above && !placement.below) { return true }
  return (placement.above !== null && column[at - 1]?.pCodeRef === placement.above) ||
    (placement.below !== null && column[at + 1]?.pCodeRef === placement.below)
}

/**
 * Board moves with per-order state:
 *  - internal → internal: optimistic overlay, then the server's answer is written to the cache;
 *    on error the overlay is removed (rollback);
 *  - anything touching a financial column: never optimistic; the server decides or asks for a flow;
 *  - a confirmed move stays visible until a list response that STARTED after the confirmation
 *    arrives, so an older in-flight refetch cannot put the card back in its old column.
 */
export function useBoardMoves ({
  columns, serverOrders, fetching, moveOrder, writeBoardPosition, refetchOrders, refetchColumns, notify,
  onRequiresCancellation, onMoved, now = Date.now
}: BoardMovesDeps) {
  const [optimistic, setOptimistic] = useState<ReadonlyMap<string, string>>(new Map())
  // Manual positions: shown at once, kept until a list response that started after the confirmation
  // arrives or the server's order already shows them.
  const [placements, setPlacements] = useState<ReadonlyMap<string, Placement>>(new Map())
  const [confirmed, setConfirmed] = useState<ReadonlyMap<string, { to: string, at: number }>>(new Map())
  const [pendingCodes, setPendingCodes] = useState<ReadonlySet<string>>(new Set())
  const pendingRef = useRef(new Set<string>())
  const fetchStartedAt = useRef<number | null>(null)
  const [freshSince, setFreshSince] = useState(0)
  // Last confirmed move: lets the card celebrate once (seq makes each confirmation a new event).
  const [lastMoved, setLastMoved] = useState<{ code: string, seq: number } | null>(null)
  const movedSeq = useRef(0)
  useEffect(() => {
    if (!lastMoved) { return }
    // Forget it after the effect: a later re-mount of the card must not replay it.
    const timer = window.setTimeout(() => setLastMoved(current => (current === lastMoved ? null : current)), 2000)
    return () => window.clearTimeout(timer)
  }, [lastMoved])

  // Track when list fetches start and finish: a finished fetch that started at T is truth for anything confirmed before T.
  useEffect(() => {
    if (fetching && fetchStartedAt.current === null) { fetchStartedAt.current = now() }
    if (!fetching && fetchStartedAt.current !== null) {
      setFreshSince(fetchStartedAt.current)
      fetchStartedAt.current = null
    }
  }, [fetching, now])

  useEffect(() => {
    if (confirmed.size === 0) { return }
    const next = new Map(confirmed)
    for (const [code, entry] of confirmed) {
      const order = serverOrders.find(o => o.pCodeRef === code)
      if (!order || order.boardColumnId === entry.to || freshSince > entry.at) { next.delete(code) }
    }
    if (next.size !== confirmed.size) { setConfirmed(next) }
  }, [serverOrders, freshSince, confirmed])

  useEffect(() => {
    if (placements.size === 0) { return }
    // Done when a list response that started after the confirmation arrived, the order left the list,
    // or the server's order already shows it (a fetch in flight at confirmation time may carry it).
    const stale = [...placements].filter(([code, p]) => p.at !== null && (freshSince > p.at || !serverOrders.some(o => o.pCodeRef === code) || isPlaced(serverOrders, code, p)))
    if (stale.length === 0) { return }
    setPlacements(previous => { const next = new Map(previous); for (const [code] of stale) { next.delete(code) } return next })
  }, [serverOrders, freshSince, placements])

  const orders = useMemo(() => {
    if (optimistic.size === 0 && confirmed.size === 0 && placements.size === 0) { return serverOrders as OrderRecord[] }
    const moved = serverOrders.map(order => {
      const to = optimistic.get(order.pCodeRef) ?? confirmed.get(order.pCodeRef)?.to
      return to ? { ...order, boardColumnId: to, boardStatusId: to } : order
    })
    return placements.size ? applyPlacements(moved, placements) : moved
  }, [serverOrders, optimistic, confirmed, placements])

  /**
   * Moves a card to another column and/or to a manual position (`position`). A same-column move is
   * only a position: no status rule applies, it is always shown at once and the list is reloaded.
   */
  const move = useCallback(async (code: string, fromColumnId: string, toColumnId: string, position?: BoardPosition): Promise<void> => {
    if (pendingRef.current.has(code)) { return }
    const source = columns.find(c => c.id === fromColumnId)
    const target = columns.find(c => c.id === toColumnId)
    const order = serverOrders.find(o => o.pCodeRef === code)
    const reorder = fromColumnId === toColumnId
    if (reorder && !position) { return }
    if (!reorder && !canMoveBetween(source, target, order)) {
      notify('Movimiento no permitido', source?.locked
        ? `${source.title} es un estado final: la orden no pasa a otros estados internos.`
        : `No se puede pasar de ${source?.title ?? 'esta columna'} a ${target?.title ?? 'ese destino'}.`, 'warning')
      void refetchColumns()
      return
    }
    const internal = source?.category === 'INTERNAL' && target?.category === 'INTERNAL'
    pendingRef.current.add(code)
    setPendingCodes(previous => new Set(previous).add(code))
    if (internal && !reorder) { setOptimistic(previous => new Map(previous).set(code, toColumnId)) }
    const placed = position && (internal || reorder)
    // delete + set: a new drop of the same card applies after every other placement (Map keeps insertion order).
    if (placed) { setPlacements(previous => { const next = new Map(previous); next.delete(code); return next.set(code, { ...position, at: null }) }) }
    try {
      const result = await moveOrder({
        pCodeRef: code, expectedStatusId: fromColumnId, toStatusId: toColumnId,
        ...(position ? { abovePCodeRef: position.above, belowPCodeRef: position.below } : {})
      })
      const to = result.data?.toStatusId ?? toColumnId
      const cached = !reorder && internal && writeBoardPosition(order, to)
      if (cached) { setConfirmed(previous => new Map(previous).set(code, { to, at: now() })) }
      // The server decides the order: reload it (a placed card stays where it was dropped until then).
      if (placed) { setPlacements(previous => new Map(previous).set(code, { ...position, at: now() })) }
      if (placed || !cached) { void refetchOrders() }
      movedSeq.current += 1
      setLastMoved({ code, seq: movedSeq.current })
      if (!reorder) { notify('Orden movida', `${code} ahora está en ${result.data?.toStatusName ?? target?.title ?? 'su nueva columna'}.`, 'success') }
      onMoved?.(code)
    } catch (error) {
      const errorCode = error instanceof OrderBoardMoveError ? error.code : null
      if (errorCode === 'REQUIRES_PAID_CANCELLATION') { onRequiresCancellation('PAID', code) }
      else if (errorCode === 'REQUIRES_UNPAID_CANCELLATION') { onRequiresCancellation('UNPAID', code) }
      else {
        // The column rules changed (workflow, or the column is now ordered by date): reload them.
        if (errorCode && (WORKFLOW_CODES.has(errorCode) || errorCode === 'DATE_ORDERED_COLUMN')) { void refetchColumns() }
        // Someone else moved it, the sale or the column order changed: take the server's truth.
        if (errorCode === 'STATUS_CONFLICT' || errorCode === 'SALE_REFUNDED' || errorCode === 'POSITION_CONFLICT' || errorCode === 'DATE_ORDERED_COLUMN') { void refetchOrders() }
        if (placed) { setPlacements(previous => { const next = new Map(previous); next.delete(code); return next }) }
        notify(errorCode && WORKFLOW_CODES.has(errorCode) ? 'Flujo de la tienda' : 'No se movió la orden',
          error instanceof Error ? error.message : 'Intenta nuevamente.', 'warning')
      }
    } finally {
      pendingRef.current.delete(code)
      setOptimistic(previous => { const next = new Map(previous); next.delete(code); return next })
      setPendingCodes(previous => { const next = new Set(previous); next.delete(code); return next })
    }
  }, [columns, serverOrders, moveOrder, writeBoardPosition, refetchOrders, refetchColumns, notify, onRequiresCancellation, onMoved, now])

  return { orders, pendingCodes, lastMoved, move }
}
