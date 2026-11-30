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
})
