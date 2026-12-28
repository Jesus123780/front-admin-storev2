import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import type { PurchaseOrder } from 'npm-pkg-hook'
import React from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import { ReceiveDialog } from './ReceiveDialog'

const mockReceive = jest.fn()
const mockNotify = jest.fn()
let mockKeys = 0
let mockValuations: unknown[] = []

jest.mock('@/components/UnitIdentity')
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++mockKeys}`,
  useGoodsReceiptMutations: () => ({ receiveGoods: mockReceive, saving: false }),
  useInventoryValuations: () => ({ items: mockValuations, loading: false, refetch: jest.fn() })
}))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (notice: unknown) => { mockNotify(notice) } }) }))
jest.mock('../invoices/register/ValuationRequiredNotice', () => ({ ValuationRequiredNotice: ({ products }: { products: unknown[] }) => <output data-testid='unvalued'>{products.length}</output> }))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ show, children, onHide, onConfirm, confirm, cancel, confirmDisabled }: { show: boolean, children: unknown, onHide: () => void, onConfirm: () => void, confirm: string, cancel: string, confirmDisabled: boolean }) => (show
      ? h('div', null, children, h('button', { onClick: onHide, type: 'button' }, cancel), h('button', { disabled: confirmDisabled, onClick: onConfirm, type: 'button' }, confirm))
      : null),
    InputHooks: ({ id, title, value, disabled, onChange, 'aria-label': label }: { id?: string, title?: string, value: string, disabled: boolean, onChange: () => void, 'aria-label'?: string }) => h('input', { id, 'aria-label': label ?? title, value, disabled, onChange }),
    Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[]) => unknown }) => h('div', null, renderBody(data, titles)),
    Section: ({ children }: { children: unknown }) => h('div', null, children),
    TableCell: ({ children }: { children: unknown }) => h('div', null, children),
    Text: ({ children }: { children: unknown }) => h('p', null, children)
  }
})

const order = {
  id: 'o1', number: 12, thirdPartyId: 's1',
  lines: [{ id: 'l1', unitId: 'p1', unitType: 'PRODUCT', unitName: 'Gaseosa', qtyOrdered: 5, qtyReceived: 0, unitPrice: '4000.00' }]
} as unknown as PurchaseOrder

const expectedInput = {
  thirdPartyId: 's1', purchaseOrderId: 'o1', notes: null,
  lines: [{ purchaseOrderLineId: 'l1', unitType: 'PRODUCT', unitId: 'p1', qty: 5, unitCost: '4000.00', lotCode: null, expiresAt: null }]
}

beforeEach(() => { mockReceive.mockReset(); mockKeys = 0; mockValuations = [] })

it('la celda de producto pide la portada de la unidad de la orden', () => {
  render(<ReceiveDialog onClose={jest.fn()} order={{ ...order, lines: [{ ...order.lines[0], unitType: 'EXTRA', unitId: 'e1' }] }} />)
  expect(unitsIn()).toEqual({ loaded: ['EXTRA:e1'], shown: ['EXTRA:e1'] })
  // Fila donde se digita: sin galería.
  expect(document.querySelector('[data-unit]')).toHaveAttribute('data-cover-only', 'true')
})

describe('ReceiveDialog: idempotencia de la recepción', () => {
  it('sin respuesta del servidor congela la recepción y reintenta con la misma clave y los mismos datos', async () => {
    mockReceive.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: true, receipt: { id: 'r3', number: 3 } })
    const onClose = jest.fn()
    render(<ReceiveDialog onClose={onClose} order={order} />)

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si la recepción quedó registrada')
    expect(screen.getByLabelText('Unidades de Gaseosa que llegan hoy')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Llegó todo lo pendiente' })).toBeDisabled()
    expect(screen.getByRole('link', { name: 'Revisar Recepciones' })).toHaveAttribute('href', '/purchases/receipts')
    expect(screen.getByRole('button', { name: 'Cerrar y revisar' })).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar recepción' })) })
    expect(mockReceive).toHaveBeenCalledTimes(2)
    expect(mockReceive.mock.calls[0]).toEqual(['key-1', expectedInput])
    expect(mockReceive.mock.calls[1]).toEqual(['key-1', expectedInput])
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ link: { text: 'Registrar factura', href: '/purchases/invoices?supplier=s1&receipt=r3' } }))
  })

  it('editar cantidades, lotes o notas no cambia la clave del diálogo', async () => {
    mockReceive.mockResolvedValueOnce({ success: true, receipt: { number: 4 } })
    render(<ReceiveDialog onClose={jest.fn()} order={order} />)

    fireEvent.change(screen.getByLabelText('Unidades de Gaseosa que llegan hoy'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Poner todo en 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'Llegó todo lo pendiente' }))
    fireEvent.change(screen.getByLabelText('Notas (opcional)'), { target: { value: 'Llegó en la mañana' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })

    expect(mockReceive).toHaveBeenCalledTimes(1)
    expect(mockReceive.mock.calls[0][0]).toBe('key-1')
    expect(mockReceive.mock.calls[0][1]).toMatchObject({ notes: 'Llegó en la mañana', lines: [{ qty: 5 }] })
  })

  it('un rechazo definitivo desbloquea la edición para corregir', async () => {
    mockReceive.mockResolvedValueOnce({ success: false, code: 'X', message: 'La orden cambió' })
    render(<ReceiveDialog onClose={jest.fn()} order={order} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('La orden cambió')
    expect(screen.getByLabelText('Unidades de Gaseosa que llegan hoy')).toBeEnabled()
  })

  it('cerrar en estado incierto avisa al padre y al reabrir usa clave nueva', async () => {
    mockReceive.mockRejectedValueOnce(new Error('Failed to fetch'))
    const onUncertainOutcome = jest.fn()
    const view = render(<ReceiveDialog onClose={jest.fn()} onUncertainOutcome={onUncertainOutcome} order={order} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar y revisar' }))
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
    view.rerender(<ReceiveDialog onClose={jest.fn()} onUncertainOutcome={onUncertainOutcome} order={null} />)
    view.rerender(<ReceiveDialog onClose={jest.fn()} onUncertainOutcome={onUncertainOutcome} order={{ ...order }} />)
    mockReceive.mockResolvedValueOnce({ success: true, receipt: { number: 5 } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })
    expect(mockReceive.mock.calls[1][0]).not.toBe(mockReceive.mock.calls[0][0])
  })

  it('si el reintento de un intento incierto es rechazado, avisa que el primero pudo registrarse y no deja reenviar', async () => {
    mockReceive.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: false, code: 'PURCHASE_OVER_RECEIPT', message: 'Recibes más de lo pendiente' })
    const onUncertainOutcome = jest.fn()
    render(<ReceiveDialog onClose={jest.fn()} onUncertainOutcome={onUncertainOutcome} order={order} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar recepción' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('El intento anterior pudo haberse registrado')
    expect(screen.getByLabelText('Unidades de Gaseosa que llegan hoy')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Recibir 5 unidades' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar y revisar' }))
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
  })

  it('un conflicto de idempotencia se explica sin texto técnico y bloquea hasta refrescar', async () => {
    mockReceive.mockResolvedValueOnce({ success: false, code: 'PURCHASE_IDEMPOTENCY_CONFLICT', message: 'idempotency key reused' })
    render(<ReceiveDialog onClose={jest.fn()} order={order} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Esta recepción pudo quedar registrada con los datos anteriores')
    expect(screen.queryByText(/idempotency/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Recibir 5 unidades' })).toBeDisabled()
  })

  it('un error GraphQL del servidor es definitivo: muestra el mensaje y no bloquea', async () => {
    mockReceive.mockRejectedValueOnce(Object.assign(new Error('No tienes permiso'), { graphQLErrors: [{ message: 'No tienes permiso' }], networkError: null }))
    render(<ReceiveDialog onClose={jest.fn()} order={order} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recibir 5 unidades' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso')
    expect(screen.queryByText(/No sabemos si/)).toBeNull()
    expect(screen.getByLabelText('Unidades de Gaseosa que llegan hoy')).toBeEnabled()
  })

  it('cantidad y costo tienen id estable para enlazar sus mensajes de error', () => {
    render(<ReceiveDialog onClose={jest.fn()} order={order} />)
    expect(screen.getByLabelText('Unidades de Gaseosa que llegan hoy')).toHaveAttribute('id', 'receive-qty-l1')
    expect(screen.getByLabelText('Costo por unidad de Gaseosa, sin impuestos')).toHaveAttribute('id', 'receive-cost-l1')
  })

  it('un producto en dos líneas pide su costo una sola vez', () => {
    mockValuations = [{ unitType: 'PRODUCT', unitId: 'p1', qtyOnHand: 4, value: null, opened: false }]
    render(<ReceiveDialog onClose={jest.fn()} order={{ ...order, lines: [order.lines[0], { ...order.lines[0], id: 'l2' }] } as PurchaseOrder} />)
    expect(screen.getByTestId('unvalued')).toHaveTextContent('1')
  })
})
