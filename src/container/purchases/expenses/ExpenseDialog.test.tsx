import {
 act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { ExpenseDialog } from './ExpenseDialog'
import { PayExpenseDialog } from './PayExpenseDialog'

const mockRegister = jest.fn()
const mockPay = jest.fn()
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => 'key-1',
  useCashSessions: () => ({ data: { getCashSessions: [{ id: 'sesion-1', status: 'OPEN', businessDate: '2026-12-27' }, { id: 'sesion-2', status: 'CLOSED', businessDate: '2026-12-26' }] } }),
  useExpenseCategories: () => ({ items: [{ key: 'RENT', label: 'Arriendo', description: '' }] }),
  useExpenseMutations: () => ({ registerExpense: mockRegister, payExpense: mockPay, saving: false }),
  useThirdParties: () => ({ items: [{ id: 't1', name: 'Arriendos SAS' }], loading: false })
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  type Option = { id: string, name: string }
  return {
    AmountInput: ({ label, value, onValueChange, 'aria-label': aria }: { label: string, value: string, onValueChange: (value?: string) => void, 'aria-label'?: string }) =>
      h('input', { 'aria-label': aria ?? label, value, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value || undefined) }),
    AwesomeModal: ({ show, children, onConfirm, confirm, confirmDisabled }: { show: boolean, children: unknown, onConfirm: () => void, confirm: string, confirmDisabled: boolean }) =>
      (show ? h('div', { role: 'dialog' }, children, h('button', { disabled: confirmDisabled, onClick: onConfirm, type: 'button' }, confirm)) : null),
    Button: ({ children, onClick, 'aria-label': label }: { children: unknown, onClick: () => void, 'aria-label'?: string }) => h('button', { 'aria-label': label, onClick, type: 'button' }, children),
    getCurrencySymbol: () => '$',
    InputDate: ({ label, onChange }: { label: string, onChange: (value: Date) => void }) => h('input', { 'aria-label': label, onChange: (event: { target: { value: string } }) => onChange(new Date(`${event.target.value}T12:00:00`)) }),
    InputHooks: ({ title, value, onChange, 'aria-label': label }: { title: string, value: string, onChange: () => void, 'aria-label'?: string }) => h('input', { 'aria-label': label ?? title, value, onChange }),
    NewSelect: ({ title, ariaLabel, value, options, disabled, onValueChange }: { title: string, ariaLabel?: string, value: string | null, options: Option[], disabled?: boolean, onValueChange: (value: string) => void }) =>
      h('select', { 'aria-label': ariaLabel ?? title, disabled, value: value ?? '', onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }, h('option', { value: '' }), options.map(({ id, name }) => h('option', { key: id, value: id }, name))),
    Text: ({ children }: { children: unknown }) => h('span', null, children)
  }
})
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: jest.fn() }) }))

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const confirm = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

describe('Formularios de gastos', () => {
  beforeAll(() => { HTMLFormElement.prototype.requestSubmit = function () { fireEvent.submit(this) } })
  beforeEach(() => { mockRegister.mockReset().mockResolvedValue({ success: true, expense: {} }); mockPay.mockReset().mockResolvedValue({ success: true, expense: {} }) })

  it('registra el gasto con importes decimales de dos cifras y la caja elegida', async () => {
    render(<ExpenseDialog onClose={jest.fn()} show />)
    expect(screen.getByRole('button', { name: 'Registrar gasto' })).toBeDisabled()
    type('Forma de pago', 'CASH')
    expect(screen.getByLabelText('Caja abierta')).toHaveTextContent('2026-12-27')
    expect(screen.getByLabelText('Caja abierta')).not.toHaveTextContent('2026-12-26')
    type('Caja abierta', 'sesion-1')
    type('Número*', 'F-9')
    type('Fecha del documento', '2026-12-20')
    type('Categoría de la línea 1', 'RENT')
    type('Descripción de la línea 1', 'Arriendo diciembre')
    type('Valor de la línea 1', '1000000.5')
    expect(screen.getByLabelText('Tratamiento del IVA de la línea 1')).toBeDisabled()
    type('IVA de la línea 1', '190000')
    type('Tratamiento del IVA de la línea 1', 'DEDUCTIBLE')
    await confirm('Registrar gasto')
    expect(mockRegister).toHaveBeenCalledWith('key-1', expect.objectContaining({
      issueDate: '2026-12-20', paymentMode: 'CASH', sessionId: 'sesion-1', docNumber: 'F-9',
      lines: [{ categoryKey: 'RENT', description: 'Arriendo diciembre', amount: '1000000.50', taxAmount: '190000.00', taxTreatment: 'DEDUCTIBLE' }]
    }))
  })

  it('a crédito exige proveedor', () => {
    render(<ExpenseDialog onClose={jest.fn()} show />)
    type('Número*', 'F-9'); type('Categoría de la línea 1', 'RENT'); type('Descripción de la línea 1', 'x'); type('Valor de la línea 1', '10')
    expect(screen.getByRole('button', { name: 'Registrar gasto' })).toBeEnabled()
    type('Forma de pago', 'CREDIT')
    expect(screen.getByRole('button', { name: 'Registrar gasto' })).toBeDisabled()
    type('Proveedor', 't1')
    expect(screen.getByRole('button', { name: 'Registrar gasto' })).toBeEnabled()
  })

  it('paga el saldo propuesto', async () => {
    render(<PayExpenseDialog expense={{ id: 'e1', number: 9, supplierName: 'Arriendos SAS', balance: '60.00' } as never} onClose={jest.fn()} />)
    await confirm('Registrar pago')
    expect(mockPay).toHaveBeenCalledWith('key-1', 'e1', { amount: '60.00', method: 'BANK', sessionId: null, reference: null })
  })
})
