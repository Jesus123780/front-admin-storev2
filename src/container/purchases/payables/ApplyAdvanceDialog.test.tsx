import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import type { SupplierPayment } from 'npm-pkg-hook'
import React from 'react'

import { ApplyAdvanceDialog } from './ApplyAdvanceDialog'

const mockApply = jest.fn()
let mockKeys = 0

jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++mockKeys}`,
  useSupplierInvoices: () => ({ items: [{ id: 'i1', number: 5, balance: '80.00' }, { id: 'i2', number: 6, balance: '5000.00' }], total: 1, loading: false, errorMessage: null, refetch: jest.fn() }),
  useSupplierPaymentMutations: () => ({ applySupplierAdvance: mockApply, saving: false })
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return { ...jest.requireActual('pkg-components'), AwesomeModal: ({ children }: { children: unknown }) => h('div', null, children) }
})

const payment = { id: 'p1', number: 3, thirdPartyId: 's1', supplierName: 'Prov', unapplied: '100.00' } as unknown as SupplierPayment

beforeEach(() => { mockApply.mockReset(); mockKeys = 0 })

describe('ApplyAdvanceDialog: idempotencia ante respuesta incierta', () => {
  it('entiende los miles como el resto de campos de dinero', async () => {
    mockApply.mockResolvedValueOnce({ success: true })
    render(<ApplyAdvanceDialog onClose={jest.fn()} payment={{ ...payment, unapplied: '9000.00' }} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 6'), { target: { value: '1.500' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Aplicar anticipo' })) })
    expect(mockApply).toHaveBeenCalledWith('p1', [{ invoiceId: 'i2', amount: '1500.00' }], expect.any(String))
  })

  it('respuesta ausente (undefined) es incierta y bloquea los valores', async () => {
    mockApply.mockResolvedValueOnce(undefined)
    render(<ApplyAdvanceDialog onClose={jest.fn()} payment={payment} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 5'), { target: { value: '10,00' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Aplicar anticipo' })) })
    expect(screen.getByLabelText('Aplicar a factura 5')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  })

  it('error GraphQL normalizado es definitivo: desbloquea y muestra el mensaje real', async () => {
    mockApply.mockResolvedValueOnce({ success: false, code: 'UNAUTHENTICATED', message: 'Sesión vencida', payment: null })
    render(<ApplyAdvanceDialog onClose={jest.fn()} payment={payment} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 5'), { target: { value: '10,00' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Aplicar anticipo' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Sesión vencida')
    expect(screen.getByRole('alert')).not.toHaveTextContent('pudo haberse registrado')
    expect(screen.getByLabelText('Aplicar a factura 5')).toBeEnabled()
  })

  it('reintento incierto rechazado avisa que la aplicación anterior pudo registrarse', async () => {
    mockApply.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: false, message: 'Supera el saldo', payment: null })
    render(<ApplyAdvanceDialog onClose={jest.fn()} payment={payment} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 5'), { target: { value: '10,00' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Aplicar anticipo' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Supera el saldo La aplicación anterior pudo haberse registrado')
  })

  it('tras un fallo de red reenvía la misma aplicación con la misma clave y bloquea los valores', async () => {
    mockApply.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: true })
    const onClose = jest.fn()
    render(<ApplyAdvanceDialog onClose={onClose} payment={payment} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 5'), { target: { value: '50,25' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Aplicar anticipo' })) })
    expect(screen.getByLabelText('Aplicar a factura 5')).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Los valores quedan bloqueados')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })) })
    expect(mockApply).toHaveBeenCalledTimes(2)
    expect(mockApply.mock.calls[1]).toEqual(mockApply.mock.calls[0])
    expect(mockApply.mock.calls[0]).toEqual(['p1', [{ invoiceId: 'i1', amount: '50.25' }], 'key-1'])
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
