import { fireEvent, render, screen } from '@testing-library/react'
import type { SupplierInvoice } from 'npm-pkg-hook'
import React from 'react'

import { CreditNoteForm } from './CreditNoteForm'

const mockRegister = jest.fn()
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => 'clave-0001',
  useSupplierCreditMutations: () => ({ registerSupplierCreditNote: mockRegister, saving: false })
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    Button: ({ children, onClick, disabled }: { children: unknown, onClick: () => void, disabled: boolean }) => h('button', { disabled, onClick, type: 'button' }, children),
    InputDate: () => null,
    InputHooks: () => null,
    NumberFormat: () => null,
    Text: ({ children }: { children: unknown }) => h('span', null, children)
  }
})
jest.mock('./components/CreditProduct', () => ({ CreditProduct: () => null }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: () => undefined }) }))

const invoice = { id: 'i1', number: 7, balance: '100.00', lines: [] } as unknown as SupplierInvoice
const show = (extra: Partial<SupplierInvoice> = {}) =>
  render(<CreditNoteForm invoice={{ ...invoice, ...extra }} onCancel={jest.fn()} onDone={jest.fn()} onSaving={jest.fn()} today='2026-12-22' />)

describe('CreditNoteForm: aviso de acción definitiva', () => {
  it('antes de registrar avisa que no se edita ni se anula y que la factura tampoco se podrá anular', () => {
    show()
    expect(screen.getByRole('note')).toHaveTextContent('no se puede editar ni anular después de registrarla, y la factura tampoco se podrá anular')
    fireEvent.click(screen.getByRole('button', { name: 'Registrar nota crédito' }))
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it('sin saldo no hay nada que registrar ni aviso', () => {
    show({ balance: '0.00' })
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Registrar nota crédito' })).toBeNull()
  })
})
