import {
  act, fireEvent, render, screen, within
} from '@testing-library/react'
import React from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import { PurchaseOrdersView } from './index'

const cancelOrder = jest.fn(async () => ({ success: true, message: null }))
const approveOrder = jest.fn(async () => ({ success: true, message: null }))
const order = {
  updatedAt: '2026-12-20T10:00:00.000Z', id: 'po-1', number: 7, thirdPartyId: 's1', supplierName: 'Proveedor Uno', status: 'APPROVED', issueDate: '2026-12-18', expectedDate: null,
  approvedAt: '2026-12-18T12:00:00.000Z', createdAt: '2026-12-18T11:00:00.000Z', closedAt: null,
  subtotal: '12000.00', tax: '0.00', total: '12000.00', closeReason: null,
  lines: [{ id: 'l1', unitId: 'p1', unitType: 'PRODUCT', unitName: 'Gaseosa', qtyOrdered: 3, qtyReceived: 1, unitPrice: '4000.00', base: '12000.00', tax: '0.00' }]
}
let orders = [order]
let denied: string[] = []
const push = jest.fn()
const historyQueries = jest.fn()
const readOrder = jest.fn()
const count = (status: string) => orders.filter(item => item.status === status).length

jest.mock('@/components/UnitIdentity')
jest.mock('npm-pkg-hook', () => ({
  PURCHASE_ORDER_STATUS_LABEL: { DRAFT: 'Borrador', APPROVED: 'Aprobada', PARTIALLY_RECEIVED: 'Recibida parcialmente', RECEIVED: 'Recibida', CLOSED: 'Cerrada', CANCELLED: 'Cancelada' },
  usePurchaseOrders: () => ({ items: orders, total: orders.length, errorMessage: null, loading: false, refetch: jest.fn() }),
  usePurchaseOrderSummary: () => ({
    summary: {
      total: orders.length, approved: count('APPROVED'), partiallyReceived: count('PARTIALLY_RECEIVED'), draft: count('DRAFT'),
      cancelled: count('CANCELLED'), closed: count('CLOSED'), received: count('RECEIVED'), overdue: 0
    }
  }),
  useGoodsReceipts: (params: { skip: boolean }) => {
    if (!params.skip) {historyQueries(params)}
    return { items: [], total: 0, loading: false }
  },
  usePurchaseOrder: (id: string | null) => {
    if (id) {readOrder(id)}
    return { order: null, loading: false, refetch: jest.fn() }
  },
  usePurchaseOrderMutations: () => ({ approvePurchaseOrder: approveOrder, cancelPurchaseOrder: cancelOrder, closePurchaseOrder: jest.fn(), saving: false }),
  useUser: () => [{ id: 'user-1' }]
}))
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn(), push }), useSearchParams: () => new URLSearchParams(window.location.search) }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ can: (name: string) => !denied.includes(name), canOperation: (name: string) => !denied.includes(name), ready: true, storeId: 'store-1' }) }))
const mockNotify = jest.fn()
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('./PurchaseOrderForm', () => ({ PurchaseOrderForm: () => <div role='dialog' aria-label='Formulario de orden' /> }))
jest.mock('./ReceiveDialog', () => ({ ReceiveDialog: ({ order: selected }: { order: typeof order | null }) => selected ? <div role='dialog' aria-label={`Recepción ${selected.number}`} /> : null }))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ show, children, title }: { show: boolean, children: React.ReactNode, title: string }) => (show ? h('div', { role: 'dialog', 'aria-label': title }, children) : null),
    Table: ({ data, renderBody, titles }: { data: unknown[], renderBody: (rows: unknown[], titles: unknown[], first: number) => React.ReactNode, titles: unknown[] }) => h('div', null, renderBody(data, titles, 0))
  }
})

beforeEach(() => {
  orders = [order]
  denied = []
  push.mockClear()
  historyQueries.mockClear()
  readOrder.mockClear()
  window.history.replaceState(null, '', '/purchases/orders')
  cancelOrder.mockClear()
  mockNotify.mockClear()
})

describe('Órdenes de compra: detalle', () => {
  it('muestra lo pendiente por línea y el avance de lo recibido', () => {
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver orden de compra 7' }))
    expect(screen.getByText(/Recibido 1 de 3 unidades\. Faltan 2\./)).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Recibir mercancía' })).toBeInTheDocument()
  })

  it('cada línea pide la portada de su unidad', () => {
    orders = [{ ...order, lines: [...order.lines, { ...order.lines[0], id: 'l2', unitId: 'e1', unitType: 'EXTRA', unitName: 'Queso' }] }]
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver orden de compra 7' }))
    expect(unitsIn()).toEqual({ loaded: ['PRODUCT:p1', 'EXTRA:e1'], shown: ['PRODUCT:p1', 'EXTRA:e1'] })
  })

  it('cancelar pide confirmación con motivo y explica la consecuencia antes de enviar', async () => {
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver orden de compra 7' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar orden' }))
    expect(screen.getByRole('group', { name: 'Cancelar la orden' })).toHaveTextContent('No se puede deshacer')
    const confirm = screen.getByRole('button', { name: 'Sí, cancelar orden' })
    expect(confirm).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motivo (obligatorio)'), { target: { value: 'Sin existencias' } })
    await act(async () => { fireEvent.click(confirm) })
    expect(cancelOrder).toHaveBeenCalledWith('po-1', 'Sin existencias')
  })

  it('«No, mantenerla» vuelve a las acciones sin cancelar', () => {
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver orden de compra 7' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar orden' }))
    fireEvent.click(screen.getByRole('button', { name: 'No, mantenerla' }))
    expect(screen.queryByRole('group', { name: 'Cancelar la orden' })).toBeNull()
    expect(cancelOrder).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cancelar orden' })).toHaveFocus()
  })

  it('doble clic en «Aprobar orden» envía una sola aprobación', async () => {
    orders = [{ ...order, status: 'DRAFT' }]
    let resolve: (value: { success: boolean, message: null }) => void = () => undefined
    approveOrder.mockClear()
    approveOrder.mockReturnValueOnce(new Promise(done => { resolve = done }))
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver orden de compra 7' }))
    const approve = screen.getByRole('button', { name: 'Aprobar orden' })
    fireEvent.click(approve); fireEvent.click(approve)
    expect(approveOrder).toHaveBeenCalledTimes(1)
    // Aprueba la versión que está viendo: si otra persona la cambió, el servidor la rechaza.
    expect(approveOrder).toHaveBeenCalledWith(order.id, '2026-12-20T10:00:00.000Z')
    await act(async () => { resolve({ success: true, message: null }) })
  })

  it('si se pierde la conexión al cancelar, avisa y no cierra el detalle', async () => {
    cancelOrder.mockRejectedValueOnce(new Error('Failed to fetch'))
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver orden de compra 7' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar orden' }))
    fireEvent.change(screen.getByLabelText('Motivo (obligatorio)'), { target: { value: 'Sin existencias' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar orden' })) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('No se pudo conectar con el servidor') }))
    expect(screen.getByRole('group', { name: 'Cancelar la orden' })).toBeInTheDocument()
  })
})

describe('Listado de órdenes', () => {
  it.each([
    ['DRAFT', 'Continuar edición', 'Formulario de orden'],
    ['APPROVED', 'Recibir mercancía', 'Recepción 7'],
    ['PARTIALLY_RECEIVED', 'Completar recepción', 'Recepción 7'],
    ['CANCELLED', 'Ver detalle', 'Orden #7']
  ])('%s abre su operación directamente', (status, label, dialog) => {
    orders = [{ ...order, status }]
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(screen.getByRole('dialog', { name: dialog })).toBeVisible()
    expect(readOrder).not.toHaveBeenCalled()
    expect(historyQueries).not.toHaveBeenCalled()
  })

  it('consulta las recepciones por el id de la orden recibida', () => {
    orders = [{ ...order, status: 'RECEIVED' }]
    render(<PurchaseOrdersView />)
    fireEvent.click(screen.getByRole('button', { name: 'Consultar recepción' }))
    expect(push).toHaveBeenCalledWith('/purchases/receipts?order=po-1&number=7')
  })

  it('solo pide las recepciones de la orden al abrir su historial', () => {
    orders = Array.from({ length: 20 }, (_, i) => ({ ...order, status: 'CLOSED', id: `po-${i}`, number: i + 1 }))
    render(<PurchaseOrdersView />)
    expect(readOrder).not.toHaveBeenCalled()
    expect(historyQueries).not.toHaveBeenCalled()
    const row = within(screen.getByRole('group', { name: 'Acciones de la orden 4' }))
    fireEvent.click(row.getByRole('button', { name: 'Ver historial' }))
    expect(historyQueries).toHaveBeenCalledWith({ purchaseOrderId: 'po-3', limit: 20, skip: false })
    expect(screen.getByText('Orden aprobada')).toBeVisible()
    expect(window.location.search).toBe('?order=po-3&history=1')
  })

  it('respeta el permiso de cada destino y ofrece detalle en modo lectura', () => {
    denied = ['receiveGoods', 'createPurchaseOrder', 'cancelPurchaseOrder', 'suppliers', 'goodsReceiptMovements', 'supplierInvoices']
    render(<PurchaseOrdersView />)
    expect(screen.queryByRole('button', { name: 'Nueva orden' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Recibir mercancía' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Ver proveedor/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.queryByText('Cancelar orden')).toBeNull()
    expect(dialog.queryByText('Facturas asociadas')).toBeNull()
    expect(dialog.queryByText('Movimientos de inventario')).toBeNull()
    expect(dialog.getByText('Cuentas por pagar del proveedor')).toHaveAttribute('href', '/purchases/payables?supplier=s1')
  })

  it('explica el ciclo de compra sin ofrecer acciones que el usuario no puede hacer', () => {
    orders = []
    denied = ['createPurchaseOrder']
    render(<PurchaseOrdersView />)
    expect(screen.getByText('Aún no hay órdenes de compra')).toBeVisible()
    expect(screen.getByText(/La cuenta por pagar se crea con la factura/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Crear primera orden' })).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Estado de la orden' })).toBeNull()
  })
})
