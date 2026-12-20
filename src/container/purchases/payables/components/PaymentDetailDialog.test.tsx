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

jest.mock('npm-pkg-hook', () => ({
  useSupplierPaymentMutations: () => ({ voidSupplierPayment: mockVoid, saving: false }),
  useSupplierPaymentLedger: (...args: unknown[]) => mockLedger(...args)
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ show, children, onHide }: { show: boolean, children: unknown, onHide: () => void }) => (show ? h('div', null, children, h('button', { onClick: onHide, type: 'button' }, 'cerrar-modal')) : null),
    InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: () => void }) => h('input', { 'aria-label': title, value, onChange })
  }
})
jest.mock('../../../../context/AccessContext', () => ({
  useAccess: () => ({ canOperation: (name: string, type: string) => !(name === 'journalEntries' && type === 'QUERY') || mockCanLedger })
}))
jest.mock('../../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))

const payment = {
  id: 'p1', number: 12, thirdPartyId: 's1', supplierName: 'Prov', accountingDate: '2026-12-18', status: 'POSTED', method: 'CASH', reference: null,
  amount: '100.00', applied: '0.00', unapplied: '100.00', applications: [], voidReason: null
} as unknown as SupplierPayment

const renderDialog = () => render(<PaymentDetailDialog canApplyAdvance={false} canVoid onApplyAdvance={jest.fn()} onClose={jest.fn()} payment={payment} />)

beforeEach(() => {
  mockCanLedger = true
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
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'duplicado' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Anular pago' })) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo anular', description: 'Sesión vencida', backgroundColor: 'error' }))
  })

  it('tras una anulación incierta, cerrar pide refrescar historial y saldos', async () => {
    mockVoid.mockResolvedValue(undefined)
    const onClose = jest.fn()
    const onUncertainOutcome = jest.fn()
    render(<PaymentDetailDialog canApplyAdvance={false} canVoid onApplyAdvance={jest.fn()} onClose={onClose} onUncertainOutcome={onUncertainOutcome} payment={payment} />)
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'duplicado' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Anular pago' })) })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo confirmar la anulación' }))
    fireEvent.click(screen.getByRole('button', { name: 'cerrar-modal' }))
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('un fallo de red notifica el error y el doble clic envía una sola anulación', async () => {
    let reject: (error: Error) => void = () => undefined
    mockVoid.mockReturnValue(new Promise((_resolve, rejectFn) => { reject = rejectFn }))
    renderDialog()
    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'duplicado' } })
    const button = screen.getByRole('button', { name: 'Anular pago' })
    fireEvent.click(button); fireEvent.click(button)
    await act(async () => { reject(new Error('Failed to fetch')) })
    expect(mockVoid).toHaveBeenCalledTimes(1)
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo confirmar la anulación', backgroundColor: 'error' }))
  })
})
