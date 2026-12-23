import { ApolloError } from '@apollo/client'
import { act, fireEvent, render, screen } from '@testing-library/react'
import React from 'react'

import { RecentOrders } from './index'

const mockCalls: Array<Record<string, unknown>> = []
const mockSkips: boolean[] = []
const STATUS_TYPES = [
  { state: 0, name: 'ESPERA' }, { state: 1, name: 'ACEPTADA' }, { state: 2, name: 'EN PROCESO' },
  { state: 3, name: 'LISTOS' }, { state: 4, name: 'CONCLUIDO' }, { state: 5, name: 'RECHAZADO' }
]
const mockStatus: { data: unknown } = { data: STATUS_TYPES }
const mockRefetch = jest.fn(() => Promise.resolve({}))
const mockEvict = jest.fn()
let mockOnSales: (() => unknown) | null = null
const mockState: { page: unknown, loading: boolean, stale: boolean, error?: ApolloError } = { page: undefined, loading: false, stale: false }

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useApolloClient: () => ({ cache: { evict: (...args: unknown[]) => mockEvict(...args) } })
}))
jest.mock('../../../../../context/AccessContext', () => ({ useAccess: () => ({ storeId: 'store-1' }) }))
jest.mock('../../../../../hooks/useRefreshOnSales', () => ({
  useRefreshOnSales: (_store: string, _enabled: boolean, refresh: () => unknown) => { mockOnSales = refresh }
}))
jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ settings: { locale: 'es-CO', timezone: 'America/Bogota' } }),
  toDate: (value: string) => new Date(value),
  useOrderStatusTypes: () => ({ data: mockStatus.data, error: undefined, refetch: jest.fn() }),
  useRecentOrders: (filter: Record<string, unknown>, options: { skip?: boolean } = {}) => {
    mockSkips.push(Boolean(options.skip))
    if (options.skip) return [undefined, { loading: false, refreshing: false, stale: false, error: undefined, refetch: mockRefetch }]
    mockCalls.push(filter)
    return [mockState.page, {
      loading: mockState.loading,
      refreshing: mockState.loading && mockState.page !== undefined,
      stale: mockState.stale,
      error: mockState.error,
      refetch: mockRefetch
    }]
  }
}))

const row = (code: string, extra: Record<string, unknown> = {}) => ({
  orderId: `id-${code}`, code, productSummary: 'Postobón personal 1.4', extraItems: 0, createdAt: '2026-12-20T17:30:00.000Z',
  statusState: 4, total: 90000, discountType: null, discountAmount: 0, netTotal: 90000, ...extra
})
const pageOf = (rows: unknown[], extra: Record<string, unknown> = {}) => ({ rows, total: 8, page: 1, pageSize: 6, hasMore: true, nextCursor: 'c1', ...extra })
const base = { preset: 'month', timezone: 'America/Bogota' }

describe('RecentOrders', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockCalls.length = 0
    mockSkips.length = 0
    mockStatus.data = STATUS_TYPES
    mockRefetch.mockClear()
    mockEvict.mockClear()
    Object.assign(mockState, { page: undefined, loading: false, stale: false, error: undefined })
  })
  afterEach(() => { jest.useRealTimers() })

  it('carga inicial: skeleton, nunca el estado vacío', () => {
    mockState.loading = true
    render(<RecentOrders baseFilter={base} />)
    expect(screen.getByRole('status', { name: 'Cargando pedidos' })).toBeInTheDocument()
    expect(screen.queryByText(/Aún no hay pedidos/)).not.toBeInTheDocument()
  })

  it('una consulta fallida muestra error, no «sin ventas»', () => {
    mockState.error = new ApolloError({ networkError: new TypeError('Failed to fetch') })
    render(<RecentOrders baseFilter={base} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión con el servidor')
    expect(screen.queryByText(/Aún no hay pedidos/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Reintentar/ }))
    expect(mockRefetch).toHaveBeenCalled()
  })

  it('error del servidor tiene su propio mensaje', () => {
    mockState.error = new ApolloError({ graphQLErrors: [{ message: 'boom' } as never] })
    render(<RecentOrders baseFilter={base} />)
    expect(screen.getByRole('alert')).toHaveTextContent('El servidor no pudo cargar')
  })

  it('comercio sin pedidos frente a búsqueda sin coincidencias', () => {
    mockState.page = pageOf([], { total: 0, hasMore: false, nextCursor: null })
    const { rerender } = render(<RecentOrders baseFilter={base} />)
    expect(screen.getByText('Aún no hay pedidos en este periodo')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar por código de pedido' }), { target: { value: 'T-99' } })
    act(() => { jest.advanceTimersByTime(300) })
    rerender(<RecentOrders baseFilter={base} />)
    expect(screen.getByText('Ningún pedido coincide con «T-99»')).toBeInTheDocument()
  })

  it('muestra filas con estado, total y descuento formateados desde el backend', () => {
    mockState.page = pageOf([row('T-1'), row('T-2', { statusState: 5, discountType: 'PERCENT', discountAmount: 9000, netTotal: 81000 })])
    render(<RecentOrders baseFilter={base} currency='COP' />)
    expect(screen.getByText('T-1')).toBeInTheDocument()
    expect(screen.getByText('Rechazado')).toBeInTheDocument()
    expect(screen.getAllByText(/81\.000,00/).length).toBeGreaterThan(0)
    expect(screen.getByText('1–2 de 8')).toBeInTheDocument()
  })

  it('debounce de 300 ms: una sola consulta por búsqueda; filtros y búsqueda reinician el cursor', () => {
    mockState.page = pageOf([row('T-1')])
    render(<RecentOrders baseFilter={base} />)
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(mockCalls[mockCalls.length - 1]).toMatchObject({ after: 'c1', statusStates: [0, 1, 2, 3, 4, 5] })
    const before = mockCalls.length
    const box = screen.getByRole('textbox', { name: 'Buscar por código de pedido' })
    for (const value of ['T', 'T-', 'T-2']) fireEvent.change(box, { target: { value } })
    act(() => { jest.advanceTimersByTime(299) })
    expect(mockCalls.slice(before).some(call => call.search)).toBe(false)
    act(() => { jest.advanceTimersByTime(1) })
    const searched = mockCalls.filter(call => call.search === 'T-2')
    expect(searched.every(call => call.after === undefined)).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Rechazados' }))
    expect(mockCalls[mockCalls.length - 1]).toMatchObject({ statusStates: [5], search: 'T-2' })
    expect(mockCalls[mockCalls.length - 1].after).toBeUndefined()
  })

  it('no consulta hasta tener la tabla de estados; «Todos» envía los estados de la tabla', () => {
    mockStatus.data = null
    mockState.page = pageOf([row('T-1')])
    const { rerender } = render(<RecentOrders baseFilter={base} />)
    expect(mockCalls).toHaveLength(0)
    expect(mockSkips.every(Boolean)).toBe(true)
    mockStatus.data = [{ state: 4, name: 'CONCLUIDO' }, { state: 2, name: 'EN PROCESO' }]
    rerender(<RecentOrders baseFilter={base} />)
    expect(mockCalls[mockCalls.length - 1]).toMatchObject({ statusStates: [2, 4] })
  })

  it('filtro sin estados en la tabla: no consulta y muestra vacío', () => {
    mockStatus.data = [{ state: 4, name: 'CONCLUIDO' }]
    mockState.page = pageOf([row('T-1')])
    render(<RecentOrders baseFilter={base} />)
    const before = mockCalls.length
    fireEvent.click(screen.getByRole('radio', { name: 'Rechazados' }))
    expect(mockCalls.length).toBe(before)
    expect(screen.getByText('No hay pedidos «Rechazados» en este periodo')).toBeInTheDocument()
  })

  it('el buscador muestra carga mientras se escribe (antes del debounce)', () => {
    mockState.page = pageOf([row('T-1')])
    render(<RecentOrders baseFilter={base} />)
    const form = screen.getByRole('search')
    expect(form).toHaveAttribute('aria-busy', 'false')
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar por código de pedido' }), { target: { value: 'T-1' } })
    expect(form).toHaveAttribute('aria-busy', 'true')
    act(() => { jest.advanceTimersByTime(300) })
    expect(form).toHaveAttribute('aria-busy', 'false')
  })

  it('una venta registrada invalida solo este widget y recarga la página visible', async () => {
    mockState.page = pageOf([row('T-1')])
    render(<RecentOrders baseFilter={base} />)
    await act(async () => { await mockOnSales?.() })
    expect(mockEvict).toHaveBeenCalledWith({ id: 'ROOT_QUERY', fieldName: 'getDashboardRecentOrders', broadcast: false })
    expect(mockRefetch).toHaveBeenCalledTimes(1)
  })
})
