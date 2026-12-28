import { act, render } from '@testing-library/react'
import React from 'react'

import type { DesktopNotice } from '../../hooks/useDesktopNotices'
import {
  cashNotice, payablesNotice, refundNotice, stockNotices
} from './desktopNoticeEvents'
import DesktopNoticeListener, { STOCK_WAIT_MS } from './DesktopNoticeListener'

const mockQuery = jest.fn()
const mockNotify = jest.fn<void, [DesktopNotice]>()
const mockClient = { query: mockQuery }
let mockStock: { skip?: boolean, onData?: (arg: unknown) => void } = {}
let mockCash: (event: { kind: string, topics: string[] }) => void = () => undefined
let mockSummary: { overdueCount: number, dueSoonCount: number } | null = null
let mockNotifyLowStock = true

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useApolloClient: () => mockClient,
  useSubscription: (_doc: unknown, options: typeof mockStock) => { mockStock = options }
}))
jest.mock('npm-pkg-hook', () => ({
  CASH_SESSIONS: 'cash',
  INVENTORY_AVAILABILITY: 'stock',
  useCashContext: () => ({ data: { cashManagementContext: { actorId: 'me', enabled: true, canRead: true } } }),
  useCashRealtime: (_store: string, _enabled: boolean, onSignal: typeof mockCash) => { mockCash = onSignal },
  useSupplierInvoiceSummary: () => ({ summary: mockSummary, refetch: jest.fn() })
}))
jest.mock('pkg-components', () => ({ formatCashMinor: (value: string) => `$${value}` }))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: () => true }) }))
jest.mock('../../hooks/useAppSettings', () => ({ useStoreSettings: () => ({ settings: { notifyLowStock: mockNotifyLowStock } }) }))
jest.mock('../../hooks/useDesktopNotices', () => ({ notifyDesktop: (notice: DesktopNotice) => { mockNotify(notice) } }))

const refund = {
  id: 'r1', kind: 'REFUND_PENDING', scope: 'TOTAL' as const, cancellation: false, saleReference: 'T-1', amountMinor: '5000', actorId: 'other', actorName: 'Ana'
}
const element = (items: Array<typeof refund>, ready = true) => (
  <DesktopNoticeListener financialActivity={items} financialActivityReady={ready} idStore='s1' />
)
const titles = (): string[] => mockNotify.mock.calls.map(([notice]) => notice.title)
const stockEvent = (onHand: number, kind = 'CHANGE') => ({
  data: { data: { inventoryAvailability: { kind, storeId: 's1', units: [{ unitType: 'PRODUCT', unitId: 'p1', onHand, managed: true }] } } }
})

describe('DesktopNoticeListener', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    mockNotify.mockReset()
    mockSummary = null
    mockNotifyLowStock = true
    jest.spyOn(document, 'hasFocus').mockReturnValue(true)
  })
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks() })

  it('devoluciones: calla el historial y avisa lo nuevo y cada cambio de estado', () => {
    const { rerender } = render(element([], false))
    rerender(element([refund]))
    expect(mockNotify).not.toHaveBeenCalled()
    rerender(element([{ ...refund, kind: 'REFUND_COMPLETED' }]))
    rerender(element([{ ...refund, id: 'r2', kind: 'ORDER_CANCELLED_UNPAID' }, refund]))
    expect(titles()).toEqual(['Devolución total', 'Pedido cancelado sin cobro'])
  })

  it('no avisa lo que hizo la misma persona con la aplicación al frente', () => {
    const { rerender } = render(element([]))
    rerender(element([{ ...refund, actorId: 'me' }]))
    expect(mockNotify).not.toHaveBeenCalled()
  })

  it('caja: la primera lectura es base; luego avisa el cierre descuadrado', async () => {
    const session = { id: 'c1', status: 'OPEN', varianceMinor: null, closedBy: null }
    mockQuery.mockResolvedValueOnce({ data: { getCashSessions: [session, { ...session, id: 'c0', status: 'CLOSED', varianceMinor: '-9' }] } })
    render(element([]))
    await act(async () => { mockCash({ kind: 'READY', topics: [] }) })
    expect(mockNotify).not.toHaveBeenCalled()
    mockQuery.mockResolvedValueOnce({ data: { getCashSessions: [{ ...session, status: 'CLOSED', varianceMinor: '-2000', closedBy: 'other' }] } })
    await act(async () => { mockCash({ kind: 'CHANGE', topics: ['SESSION'] }) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Caja cerrada con diferencia', body: 'Faltante de $2000' }))
  })

  it('stock: consulta al bajar, no al reponer', async () => {
    jest.useFakeTimers()
    mockQuery.mockResolvedValue({ data: { productFoodsOne: { pId: 'p1', pName: 'Pan', stock: 2, stockStatus: 'LOW_STOCK' } } })
    render(element([]))
    mockStock.onData?.(stockEvent(2))
    mockStock.onData?.(stockEvent(9, 'READY'))
    await act(async () => { await jest.advanceTimersByTimeAsync(STOCK_WAIT_MS) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Stock bajo', body: 'Pan · existencias: 2' }))
    mockStock.onData?.(stockEvent(4))
    await act(async () => { await jest.advanceTimersByTimeAsync(STOCK_WAIT_MS) })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('stock: respeta «Avisar stock bajo» del comercio', () => {
    mockNotifyLowStock = false
    render(element([]))
    expect(mockStock.skip).toBe(true)
  })

  it('facturas vencidas o por vencer', () => {
    mockSummary = { overdueCount: 2, dueSoonCount: 1 }
    render(element([]))
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Facturas de compra vencidas', body: 'Vencidas: 2 · Por vencer: 1' }))
  })
})

describe('reglas de los avisos', () => {
  const money = (value: string): string => value

  it('caja cuadrada, abierta o sin diferencia conocida no avisa; por aprobar sí', () => {
    expect(cashNotice({ id: 'a', status: 'CLOSED', varianceMinor: '0' }, money)).toBeNull()
    expect(cashNotice({ id: 'a', status: 'CLOSED', varianceMinor: null }, money)).toBeNull()
    expect(cashNotice({ id: 'a', status: 'OPEN', varianceMinor: '5' }, money)).toBeNull()
    expect(cashNotice({ id: 'a', status: 'PENDING_APPROVAL', varianceMinor: null }, money)?.title).toBe('Cierre de caja por aprobar')
  })

  it('un tipo desconocido no avisa y sin facturas pendientes tampoco', () => {
    expect(refundNotice({ ...refund, kind: 'OTRO' }, money)).toBeNull()
    expect(payablesNotice({ overdueCount: 0, dueSoonCount: 0 }, 'd')).toBeNull()
  })

  it('agrupa cuando bajan muchos productos', () => {
    const items = ['1', '2', '3', '4'].map(pId => ({ pId, pName: pId, stock: 0, stockStatus: 'OUT_OF_STOCK' }))
    expect(stockNotices(items, 'd')).toHaveLength(1)
    expect(stockNotices([...items.slice(0, 2), { ...items[2], stockStatus: 'AVAILABLE' }], 'd')).toHaveLength(2)
  })
})
