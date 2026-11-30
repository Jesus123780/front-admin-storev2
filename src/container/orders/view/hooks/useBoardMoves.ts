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
  moveOrder: (input: { pCodeRef: string, expectedStatusId: string, toStatusId: string }) => Promise<MoveResult>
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
  const [confirmed, setConfirmed] = useState<ReadonlyMap<string, { to: string, at: number }>>(new Map())
  const [pendingCodes, setPendingCodes] = useState<ReadonlySet<string>>(new Set())
  const pendingRef = useRef(new Set<string>())
  const fetchStartedAt = useRef<number | null>(null)
  const [freshSince, setFreshSince] = useState(0)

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

  const orders = useMemo(() => {
    if (optimistic.size === 0 && confirmed.size === 0) { return serverOrders as OrderRecord[] }
    return serverOrders.map(order => {
      const to = optimistic.get(order.pCodeRef) ?? confirmed.get(order.pCodeRef)?.to
      return to ? { ...order, boardColumnId: to, boardStatusId: to } : order
    })
  }, [serverOrders, optimistic, confirmed])

  const move = useCallback(async (code: string, fromColumnId: string, toColumnId: string): Promise<void> => {
    if (pendingRef.current.has(code)) { return }
    const source = columns.find(c => c.id === fromColumnId)
    const target = columns.find(c => c.id === toColumnId)
    const order = serverOrders.find(o => o.pCodeRef === code)
    if (!canMoveBetween(source, target, order)) {
      notify('Movimiento no permitido', source?.locked
        ? `${source.title} es un estado final: la orden no pasa a otros estados internos.`
        : `No se puede pasar de ${source?.title ?? 'esta columna'} a ${target?.title ?? 'ese destino'}.`, 'warning')
      void refetchColumns()
      return
    }
    const internal = source?.category === 'INTERNAL' && target?.category === 'INTERNAL'
    pendingRef.current.add(code)
    setPendingCodes(previous => new Set(previous).add(code))
    if (internal) { setOptimistic(previous => new Map(previous).set(code, toColumnId)) }
    try {
      const result = await moveOrder({ pCodeRef: code, expectedStatusId: fromColumnId, toStatusId: toColumnId })
      const to = result.data?.toStatusId ?? toColumnId
      if (internal && writeBoardPosition(order, to)) {
        setConfirmed(previous => new Map(previous).set(code, { to, at: now() }))
      } else {
        void refetchOrders()
      }
      notify('Orden movida', `${code} ahora está en ${result.data?.toStatusName ?? target?.title ?? 'su nueva columna'}.`, 'success')
      onMoved?.(code)
    } catch (error) {
      const errorCode = error instanceof OrderBoardMoveError ? error.code : null
      if (errorCode === 'REQUIRES_PAID_CANCELLATION') { onRequiresCancellation('PAID', code) }
      else if (errorCode === 'REQUIRES_UNPAID_CANCELLATION') { onRequiresCancellation('UNPAID', code) }
      else {
        if (errorCode && WORKFLOW_CODES.has(errorCode)) { void refetchColumns() }
        // Someone else moved it or the sale changed: take the server's truth.
        if (errorCode === 'STATUS_CONFLICT' || errorCode === 'SALE_REFUNDED') { void refetchOrders() }
        notify(errorCode && WORKFLOW_CODES.has(errorCode) ? 'Flujo de la tienda' : 'No se movió la orden',
          error instanceof Error ? error.message : 'Intenta nuevamente.', 'warning')
      }
    } finally {
      pendingRef.current.delete(code)
      setOptimistic(previous => { const next = new Map(previous); next.delete(code); return next })
      setPendingCodes(previous => { const next = new Set(previous); next.delete(code); return next })
    }
  }, [columns, serverOrders, moveOrder, writeBoardPosition, refetchOrders, refetchColumns, notify, onRequiresCancellation, onMoved, now])

  return { orders, pendingCodes, move }
}
