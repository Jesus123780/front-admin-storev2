import {
 act, renderHook, waitFor 
} from '@testing-library/react'

import { BOARD_COLUMNS, REGRESSION_ORDERS } from '../model/orderBoard.fixtures'
import { type BoardMovesDeps, useBoardMoves } from './useBoardMoves'

jest.mock('npm-pkg-hook', () => {
  class OrderBoardMoveError extends Error {
    constructor (message: string, readonly code: string | null) { super(message) }
  }
  return { OrderBoardMoveError }
})
const { OrderBoardMoveError } = jest.requireMock('npm-pkg-hook') as { OrderBoardMoveError: new (m: string, c: string | null) => Error }

// T-11203789 (paid, concluded) sits in ACEPTADA; the workflow allows ACEPTADA → EN PROCESO.
const CODE = 'T-11203789'
const columnOf = (orders: Array<{ pCodeRef: string, boardColumnId?: string | null }>) => orders.find(o => o.pCodeRef === CODE)?.boardColumnId

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const setup = (overrides: Partial<BoardMovesDeps> = {}) => {
  const deps: BoardMovesDeps = {
    columns: BOARD_COLUMNS,
    serverOrders: REGRESSION_ORDERS,
    fetching: false,
    moveOrder: jest.fn(),
    writeBoardPosition: jest.fn(() => true),
    refetchOrders: jest.fn(),
    refetchColumns: jest.fn(),
    notify: jest.fn(),
    onRequiresCancellation: jest.fn(),
    ...overrides
  }
  const hook = renderHook((props: BoardMovesDeps) => useBoardMoves(props), { initialProps: deps })
  return { deps, ...hook }
}

describe('useBoardMoves', () => {
  it('movimiento interno: optimista, luego confirmado en caché sin recargar la lista', async () => {
    const pending = deferred<{ data: { toStatusId: string, toStatusName: string } }>()
    const { result, deps } = setup({ moveOrder: jest.fn(() => pending.promise) })

    let done!: Promise<void>
    act(() => { done = result.current.move(CODE, 'st-accepted', 'st-process') })
    expect(columnOf(result.current.orders)).toBe('st-process')
    expect(result.current.pendingCodes.has(CODE)).toBe(true)

    await act(async () => { pending.resolve({ data: { toStatusId: 'st-process', toStatusName: 'EN PROCESO' } }); await done })
    expect(deps.writeBoardPosition).toHaveBeenCalledWith(expect.objectContaining({ pCodeRef: CODE }), 'st-process')
    expect(deps.refetchOrders).not.toHaveBeenCalled()
    expect(columnOf(result.current.orders)).toBe('st-process')
    expect(result.current.pendingCodes.size).toBe(0)
    // The confirmation is an event for the card (success effect), numbered so each one is new.
    expect(result.current.lastMoved).toEqual({ code: CODE, seq: 1 })
  })

  it('error: revierte la tarjeta a su columna y avisa', async () => {
    const pending = deferred<never>()
    const { result, deps } = setup({ moveOrder: jest.fn(() => pending.promise) })

    let done!: Promise<void>
    act(() => { done = result.current.move(CODE, 'st-accepted', 'st-process') })
    expect(columnOf(result.current.orders)).toBe('st-process')
    await act(async () => { pending.reject(new Error('Sin conexión')); await done })

    expect(columnOf(result.current.orders)).toBe('st-accepted')
    expect(deps.notify).toHaveBeenCalledWith('No se movió la orden', 'Sin conexión', 'warning')
    expect(result.current.lastMoved).toBeNull()
  })

  it('financiero: nunca optimista; RECHAZADA cobrada abre el flujo de cancelación', async () => {
    const pending = deferred<never>()
    const { result, deps } = setup({ moveOrder: jest.fn(() => pending.promise) })

    let done!: Promise<void>
    act(() => { done = result.current.move(CODE, 'st-accepted', 'st-rejected') })
    expect(columnOf(result.current.orders)).toBe('st-accepted')
    await act(async () => { pending.reject(new OrderBoardMoveError('Cobrada', 'REQUIRES_PAID_CANCELLATION')); await done })

    expect(deps.onRequiresCancellation).toHaveBeenCalledWith('PAID', CODE)
    expect(columnOf(result.current.orders)).toBe('st-accepted')
  })

  it('dos disparos en el mismo tick envían una sola mutación', async () => {
    const pending = deferred<{ data: { toStatusId: string } }>()
    const moveOrder = jest.fn(() => pending.promise)
    const { result } = setup({ moveOrder })

    let first!: Promise<void>
    act(() => {
      first = result.current.move(CODE, 'st-accepted', 'st-process')
      void result.current.move(CODE, 'st-accepted', 'st-process')
    })
    await act(async () => { pending.resolve({ data: { toStatusId: 'st-process' } }); await first })
    expect(moveOrder).toHaveBeenCalledTimes(1)
  })

  it('un refetch iniciado ANTES de confirmar no devuelve la tarjeta a su columna vieja', async () => {
    let clock = 1000
    const { result, rerender, deps } = setup({ now: () => clock, moveOrder: jest.fn(async () => ({ data: { toStatusId: 'st-process' } })) })

    // A list fetch starts at t=1000 (before the move)…
    rerender({ ...deps, fetching: true })
    clock = 2000
    await act(async () => { await result.current.move(CODE, 'st-accepted', 'st-process') })
    // …and returns the old position at t=3000: the confirmed move stays.
    clock = 3000
    rerender({ ...deps, fetching: false, serverOrders: [...REGRESSION_ORDERS] })
    expect(columnOf(result.current.orders)).toBe('st-process')

    // A fetch that starts after the confirmation is the truth (e.g. someone else moved it back).
    clock = 4000
    rerender({ ...deps, fetching: true, serverOrders: [...REGRESSION_ORDERS] })
    rerender({ ...deps, fetching: false, serverOrders: [...REGRESSION_ORDERS] })
    await waitFor(() => expect(columnOf(result.current.orders)).toBe('st-accepted'))
  })

  it('destino no permitido por el flujo: no llama al servidor y refresca las reglas', async () => {
    const { result, deps } = setup()
    await act(async () => { await result.current.move(CODE, 'st-accepted', 'st-ready') })
    expect(deps.moveOrder).not.toHaveBeenCalled()
    expect(deps.refetchColumns).toHaveBeenCalled()
  })

  describe('orden manual', () => {
    const codesIn = (orders: Array<{ pCodeRef: string, boardColumnId?: string | null }>, column: string) =>
      orders.filter(o => o.boardColumnId === column).map(o => o.pCodeRef)
    // Two cards of the same internal column, so one can go above the other.
    const twoInColumn = () => {
      const column = 'st-accepted'
      const base = REGRESSION_ORDERS.filter(o => o.boardColumnId === column)
      const extra = { ...base[0], pCodeRef: 'T-EXTRA-1' }
      return { column, orders: [...REGRESSION_ORDERS, extra] }
    }

    it('reordenar en la columna: se ve al instante, envía los vecinos, recarga y no avisa como cambio de etapa', async () => {
      const { column, orders } = twoInColumn()
      const pending = deferred<{ data: { toStatusId: string, toStatusName: string } }>()
      const { result, deps } = setup({ serverOrders: orders, moveOrder: jest.fn(() => pending.promise) })
      const before = codesIn(result.current.orders, column)
      const last = before[before.length - 1]

      let done!: Promise<void>
      act(() => { done = result.current.move(last, column, column, { above: null, below: before[0] }) })
      expect(codesIn(result.current.orders, column)[0]).toBe(last)
      await act(async () => { pending.resolve({ data: { toStatusId: column, toStatusName: 'ACEPTADA' } }); await done })

      expect(deps.moveOrder).toHaveBeenCalledWith({ pCodeRef: last, expectedStatusId: column, toStatusId: column, abovePCodeRef: null, belowPCodeRef: before[0] })
      expect(deps.writeBoardPosition).not.toHaveBeenCalled()
      expect(deps.refetchOrders).toHaveBeenCalledTimes(1)
      expect(deps.notify).not.toHaveBeenCalled()
      // Until a list response that started after the confirmation arrives, it stays where it was dropped.
      expect(codesIn(result.current.orders, column)[0]).toBe(last)
    })

    it('sin posición, soltar en la misma columna no hace nada', async () => {
      const { column, orders } = twoInColumn()
      const { result, deps } = setup({ serverOrders: orders })
      await act(async () => { await result.current.move('T-EXTRA-1', column, column) })
      expect(deps.moveOrder).not.toHaveBeenCalled()
    })

    it('conflicto de posición: vuelve al orden anterior, recarga y avisa', async () => {
      const { column, orders } = twoInColumn()
      const pending = deferred<never>()
      const { result, deps } = setup({ serverOrders: orders, moveOrder: jest.fn(() => pending.promise) })
      const before = codesIn(result.current.orders, column)
      const last = before[before.length - 1]

      let done!: Promise<void>
      act(() => { done = result.current.move(last, column, column, { above: null, below: before[0] }) })
      await act(async () => { pending.reject(new OrderBoardMoveError('El orden de la columna cambió.', 'POSITION_CONFLICT')); await done })

      expect(codesIn(result.current.orders, column)).toEqual(before)
      expect(deps.refetchOrders).toHaveBeenCalled()
      expect(deps.notify).toHaveBeenCalledWith('No se movió la orden', 'El orden de la columna cambió.', 'warning')
    })

    it('columna ordenada por fecha: recarga reglas y lista, y la tarjeta vuelve a su lugar', async () => {
      const { column, orders } = twoInColumn()
      const pending = deferred<never>()
      const { result, deps } = setup({ serverOrders: orders, moveOrder: jest.fn(() => pending.promise) })
      const before = codesIn(result.current.orders, column)
      const last = before[before.length - 1]

      let done!: Promise<void>
      act(() => { done = result.current.move(last, column, column, { above: null, below: before[0] }) })
      await act(async () => { pending.reject(new OrderBoardMoveError('Esta etapa se ordena por fecha.', 'DATE_ORDERED_COLUMN')); await done })

      expect(codesIn(result.current.orders, column)).toEqual(before)
      expect(deps.refetchColumns).toHaveBeenCalledTimes(1)
      expect(deps.refetchOrders).toHaveBeenCalledTimes(1)
      expect(deps.notify).toHaveBeenCalledWith('No se movió la orden', 'Esta etapa se ordena por fecha.', 'warning')
    })

    // Three cards of the same column: [CODE, X1, X2] in server order.
    const threeInColumn = () => {
      const column = 'st-accepted'
      const base = REGRESSION_ORDERS.find(o => o.pCodeRef === CODE)!
      const x1 = { ...base, pCodeRef: 'T-X1' }
      const x2 = { ...base, pCodeRef: 'T-X2' }
      return { column, x1, x2, orders: [...REGRESSION_ORDERS, x1, x2] }
    }
    const reorderOk = (column: string) => jest.fn(async () => ({ data: { toStatusId: column } }))

    it('fetch en curso al confirmar: la colocación se suelta cuando el servidor ya la muestra', async () => {
      let clock = 1000
      const { column, x1, x2, orders } = threeInColumn()
      const { result, rerender, deps } = setup({ now: () => clock, serverOrders: orders, moveOrder: reorderOk(column) })
      // A list fetch starts at t=1000, before the move is confirmed at t=2000.
      rerender({ ...deps, fetching: true })
      clock = 2000
      await act(async () => { await result.current.move('T-X2', column, column, { above: null, below: CODE }) })
      expect(codesIn(result.current.orders, column)).toEqual(['T-X2', CODE, 'T-X1'])

      // The in-flight fetch returns the order before the move: the placement stays.
      clock = 3000
      rerender({ ...deps, fetching: false, serverOrders: [...orders] })
      expect(codesIn(result.current.orders, column)).toEqual(['T-X2', CODE, 'T-X1'])
      // The server's order now shows the move (cache update, no fetch boundary after the confirmation).
      const base = REGRESSION_ORDERS
      rerender({ ...deps, fetching: false, serverOrders: [x2, ...base, x1] })
      // Someone else then moves the neighbour to the bottom: the card does not follow it.
      rerender({ ...deps, fetching: false, serverOrders: [x2, x1, ...base] })
      await waitFor(() => expect(codesIn(result.current.orders, column)).toEqual(['T-X2', 'T-X1', CODE]))
    })

    it('un fetch iniciado después de confirmar manda aunque traiga otro orden', async () => {
      let clock = 1000
      const { column, x1, x2, orders } = threeInColumn()
      const { result, rerender, deps } = setup({ now: () => clock, serverOrders: orders, moveOrder: reorderOk(column) })
      await act(async () => { await result.current.move('T-X2', column, column, { above: null, below: CODE }) })
      clock = 2000
      rerender({ ...deps, fetching: true })
      rerender({ ...deps, fetching: false, serverOrders: [x1, ...REGRESSION_ORDERS, x2] })
      await waitFor(() => expect(codesIn(result.current.orders, column)).toEqual(['T-X1', CODE, 'T-X2']))
    })

    it('soltar de nuevo la misma tarjeta se aplica después de las demás colocaciones', async () => {
      const { column, orders } = threeInColumn()
      const { result } = setup({ serverOrders: orders, moveOrder: reorderOk(column) })
      await act(async () => { await result.current.move('T-X2', column, column, { above: null, below: CODE }) })
      await act(async () => { await result.current.move(CODE, column, column, { above: null, below: 'T-X2' }) })
      await act(async () => { await result.current.move('T-X2', column, column, { above: null, below: CODE }) })
      const shown = codesIn(result.current.orders, column)
      // The latest drop wins: T-X2 right above CODE.
      expect(shown[shown.indexOf(CODE) - 1]).toBe('T-X2')
    })
  })
})

