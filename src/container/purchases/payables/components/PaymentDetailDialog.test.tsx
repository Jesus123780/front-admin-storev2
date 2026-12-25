import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import type { SupplierPayment } from 'npm-pkg-hook'
import React from 'react'

import { PaymentDetailDialog } from './PaymentDetailDialog'

const mockVoid = jest.fn()
const mockNotify = jest.fn()
const mockLedger = jest.fn()
let mockCanLedger = true
let mockSettlement: unknown = null
const openSession = { id: 'c1', registerId: 'r1', status: 'OPEN', openedBy: 'me', businessDate: '2026-12-18' }
let mockSessions = [openSession]

jest.mock('../../../../../node_modules/npm-pkg-hook/src/hooks/useCashManagement', () => ({
  useCashContext: () => ({ data: { cashManagementContext: { actorId: 'me' } } }),
  useCashRegisters: () => ({ data: { getCashRegisters: [{ id: 'r1', name: 'Principal' }, { id: 'r2', name: 'Barra' }] } }),
  useCashSessions: () => ({ data: { getCashSessions: mockSessions }, loading: false })
}))
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../../node_modules/npm-pkg-hook/src/hooks/useCashReturn'),
  useSupplierPaymentMutations: () => ({ voidSupplierPayment: mockVoid, saving: false }),
  useSupplierPaymentSettlement: () => ({ settlement: mockSettlement, loading: false, errorMessage: null }),
  useSupplierPaymentLedger: (...args: unknown[]) => mockLedger(...args)
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ show, children, onHide }: { show: boolean, children: unknown, onHide: () => void }) => (show ? h('div', null, children, h('button', { onClick: onHide, type: 'button' }, 'cerrar-modal')) : null),
    NewSelect: ({ title, value, options, onValueChange }: { title: string, value: string, options: Array<{ value: string, label: string }>, onValueChange: (value: string) => void }) =>
      h('select', { 'aria-label': title, value, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }, h('option', { value: '' }), options.map(option => h('option', { key: option.value, value: option.value }, option.label))),
    InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: () => void }) => h('input', { 'aria-label': title, value, onChange })
  }
})
jest.mock('../../../../context/AccessContext', () => ({
  useAccess: () => ({ canOperation: (name: string, type: string) => !(name === 'journalEntries' && type === 'QUERY') || mockCanLedger })
}))
jest.mock('../../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))

const payment = {
  id: 'p1', number: 12, thirdPartyId: 's1', supplierName: 'Prov', accountingDate: '2026-12-18', status: 'POSTED', method: 'CASH', reference: null,
  amount: '100.00', applied: '0.00', unapplied: '100.00', applications: [], voidReason: null, sessionId: 'c1'
} as unknown as SupplierPayment

const renderDialog = () => render(<PaymentDetailDialog canApplyAdvance={false} canVoid onApplyAdvance={jest.fn()} onClose={jest.fn()} payment={payment} />)

beforeEach(() => {
  mockCanLedger = true
  mockSettlement = null
  mockSessions = [openSession]
  mockVoid.mockReset(); mockNotify.mockReset()
  mockLedger.mockReset().mockReturnValue({ entries: [], loading: false, errorMessage: null, refetch: jest.fn() })
})

describe('PaymentDetailDialog: trazabilidad contable', () => {
  it('sin permiso contable no consulta el asiento ni afirma que no existe', () => {
    mockCanLedger = false
    renderDialog()
    expect(mockLedger).toHaveBeenCalledWith('p1', { skip: true })
    expect(screen.getByText('Requiere permiso de contabilidad para ver el asiento.')).toBeInTheDocument()
    expect(screen.queryByText('Sin asientos asociados a este pago.')).toBeNull()
  })

  it('con permiso y lista vacía confirmada informa que no hay asientos', () => {
    renderDialog()
    expect(mockLedger).toHaveBeenCalledWith('p1', { skip: false })
    expect(screen.getByText('Sin asientos asociados a este pago.')).toBeInTheDocument()
  })
})

describe('PaymentDetailDialog: anulación', () => {
  it('error GraphQL normalizado notifica el mensaje real, no «Error inesperado»', async () => {
    mockVoid.mockResolvedValue({ success: false, code: 'UNAUTHENTICATED', message: 'Sesión vencida', payment: null })
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Anular pago' }))
    expect(mockVoid).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'duplicado' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' })) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo anular', description: 'Sesión vencida', backgroundColor: 'error' }))
  })

  it('tras una anulación incierta, cerrar pide refrescar historial y saldos', async () => {
    mockVoid.mockResolvedValue(undefined)
    const onClose = jest.fn()
    const onUncertainOutcome = jest.fn()
    render(<PaymentDetailDialog canApplyAdvance={false} canVoid onApplyAdvance={jest.fn()} onClose={onClose} onUncertainOutcome={onUncertainOutcome} payment={payment} />)
    fireEvent.click(screen.getByRole('button', { name: 'Anular pago' }))
    expect(mockVoid).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'duplicado' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' })) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo confirmar la anulación' }))
    fireEvent.click(screen.getByRole('button', { name: 'cerrar-modal' }))
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('un fallo de red notifica el error y el doble clic envía una sola anulación', async () => {
    let reject: (error: Error) => void = () => undefined
    mockVoid.mockReturnValue(new Promise((_resolve, rejectFn) => { reject = rejectFn }))
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Anular pago' }))
    expect(mockVoid).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'duplicado' } })
    const button = screen.getByRole('button', { name: 'Sí, anular' })
    fireEvent.click(button); fireEvent.click(button)
    await act(async () => { reject(new Error('Failed to fetch')) })
    expect(mockVoid).toHaveBeenCalledTimes(1)
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo confirmar la anulación', backgroundColor: 'error' }))
  })

  const start = () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Anular pago' }))
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'duplicado' } })
  }

  it('avisa que es definitivo; con la caja abierta el efectivo vuelve a ella sin elegir otra', async () => {
    mockVoid.mockResolvedValue({ success: true, payment })
    start()
    expect(screen.getByText(/Es definitivo/)).toBeInTheDocument()
    expect(screen.getByText(/vuelve a la caja de donde salió/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Caja donde entra el efectivo')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' })) })
    expect(mockVoid).toHaveBeenCalledWith('p1', 'duplicado', { returnSessionId: null })
  })

  it('con la caja del pago cerrada exige elegir la caja abierta que recibe el dinero', async () => {
    mockVoid.mockResolvedValue({ success: true, payment })
    mockSessions = [{ ...openSession, status: 'CLOSED' }, { ...openSession, id: 'c2' }, { ...openSession, id: 'c3', registerId: 'r2' }, { ...openSession, id: 'c4', openedBy: 'otra' }]
    start()
    expect(screen.getByRole('button', { name: 'Sí, anular' })).toBeDisabled()
    const picker = screen.getByLabelText('Caja donde entra el efectivo')
    expect(picker.querySelectorAll('option')).toHaveLength(3)
    fireEvent.change(picker, { target: { value: 'c3' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' })) })
    expect(mockVoid).toHaveBeenCalledWith('p1', 'duplicado', { returnSessionId: 'c3' })
  })

  it.each([
    ['la caja sigue abierta por otra persona', [{ ...openSession, openedBy: 'otra' }], /a nombre de otra persona/],
    ['ya cerró y no hay caja propia abierta', [{ ...openSession, status: 'CLOSED' }], /Abre tu caja/]
  ])('no deja anular si %s', (_name, sessions, message) => {
    mockSessions = sessions
    start()
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sí, anular' })).toBeDisabled()
  })

  it('deshace solo el anticipo aplicado, sin tocar la caja', async () => {
    mockVoid.mockResolvedValue({ success: true, payment })
    const applications = [
      { id: 'a1', invoiceId: 'i1', invoiceNumber: 7, amount: '40.00', status: 'ACTIVE', advanceBatch: null },
      { id: 'a2', invoiceId: 'i2', invoiceNumber: 8, amount: '60.00', status: 'ACTIVE', advanceBatch: 'b1' }
    ]
    render(<PaymentDetailDialog canApplyAdvance={false} canVoid onApplyAdvance={jest.fn()} onClose={jest.fn()} payment={{ ...payment, applications } as SupplierPayment} />)
    expect(screen.getAllByRole('button', { name: /Deshacer el anticipo/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer el anticipo aplicado a la factura #8' }))
    expect(screen.getByText(/la factura #8 vuelve a deber/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'era otra' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, deshacer' })) })
    expect(mockVoid).toHaveBeenCalledWith('p1', 'era otra', { advanceBatch: 'b1' })
  })

  it('si la caja ya había revertido el efectivo, avisa que no entró dinero de nuevo', async () => {
    mockVoid.mockResolvedValue({ success: true, payment, cashReturned: false })
    start()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' })) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pago anulado', description: expect.stringContaining('no entró dinero de nuevo') }))
  })
})

describe('PaymentDetailDialog: cómo se liquidó', () => {
  const settlement = {
    resolution: 'ADVANCE', debt: '104760.00', cash: '104800.00', bank: '0.00', applied: '104760.00', pending: '0.00', advance: '40.00', advanceReason: 'Sin cambio', createdBy: 'me', createdAt: '2026-12-22T20:00:00.000Z',
    payments: [{ id: 'p1', number: 12, method: 'CASH', amount: '104800.00', status: 'POSTED', reference: null, sessionId: 'c1' }]
  }
  it('muestra deuda, medios, pendiente, anticipo y su motivo; un pago anterior no muestra nada inventado', () => {
    const { unmount } = renderDialog()
    expect(screen.queryByRole('region', { name: 'Cómo se liquidó' })).toBeNull()
    unmount()
    mockSettlement = settlement
    renderDialog()
    const facts = [...screen.getByRole('region', { name: 'Cómo se liquidó' }).querySelectorAll('dd')].map(node => node.textContent)
    expect(facts).toEqual(['$ 104.760,00', '$ 104.800,00', '$ 0,00', '$ 104.760,00', '$ 0,00', '$ 40,00'])
    expect(screen.getByText('Motivo del anticipo: Sin cambio')).toBeInTheDocument()
  })

  it('anular la transferencia de un mixto avisa que anula las dos partes y devuelve el efectivo a la caja elegida', async () => {
    mockSessions = [{ ...openSession, id: 'c9', registerId: 'r2' }]
    mockSettlement = { ...settlement, resolution: 'MIXED', payments: [{ ...settlement.payments[0], id: 'p0', number: 11, amount: '104750.00' }, { ...settlement.payments[0], method: 'BANK', amount: '10.00', sessionId: null }] }
    mockVoid.mockResolvedValue({ success: true, cashReturned: true })
    render(<PaymentDetailDialog canApplyAdvance={false} canVoid onApplyAdvance={jest.fn()} onClose={jest.fn()} payment={{ ...payment, method: 'BANK', sessionId: null }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Anular pago' }))
    expect(screen.getByText(/También se anula el pago #11/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'Error' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' })) })
    expect(mockVoid).toHaveBeenCalledWith('p1', 'Error', { returnSessionId: 'c9' })
  })
})
