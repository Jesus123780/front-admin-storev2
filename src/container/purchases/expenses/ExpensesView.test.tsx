import {
 act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { ExpensesView } from './index'

const mockVoid = jest.fn()
const mockNotify = jest.fn()
const mockUseExpenses = jest.fn()
const openSession = { id: 'c1', registerId: 'r1', status: 'OPEN', openedBy: 'me', businessDate: '2026-12-22' }
let mockSummary: Record<string, unknown> | null = null
let mockSessions = [openSession]
let mockCanVoid = true
const base = {
  id: 'e1', number: 9, supplierName: 'Arriendos', docLabel: 'F1', accountingDate: '2026-12-20', dueDate: '2027-01-20', paymentMode: 'CREDIT', status: 'POSTED',
  total: '100.00', paid: '40.00', balance: '60.00', voidReason: null, sessionId: null as string | null, lines: [],
  payments: [{ id: 'p1', number: 3, method: 'CASH', amount: '40.00', accountingDate: '2026-12-21', reference: null, sessionId: 'c1' }]
}
let mockExpense: Record<string, unknown> = base
jest.mock('../../../../node_modules/npm-pkg-hook/src/hooks/useCashManagement', () => ({
  useCashContext: () => ({ data: { cashManagementContext: { actorId: 'me' } } }),
  useCashRegisters: () => ({ data: { getCashRegisters: [{ id: 'r1', name: 'Principal' }] } }),
  useCashSessions: () => ({ data: { getCashSessions: mockSessions }, loading: false })
}))
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useCashReturn'),
  useExpenses: (...args: unknown[]) => { mockUseExpenses(...args); return ({ items: [mockExpense], total: 1, loading: false, errorMessage: null, refetch: jest.fn() }) },
  useExpenseSummary: () => ({ summary: mockSummary, loading: false, errorMessage: null }),
  useExpenseMutations: () => ({ voidExpense: mockVoid, saving: false })
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    AwesomeModal: ({ show, children }: { show: boolean, children: unknown }) => (show ? h('div', { role: 'dialog' }, children) : null),
    Button: ({ children, onClick, disabled, 'aria-label': label }: { children: unknown, onClick: () => void, disabled: boolean, 'aria-label'?: string }) => h('button', { 'aria-label': label, disabled, onClick, type: 'button' }, children),
    InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: () => void }) => h('input', { 'aria-label': title, value, onChange }),
    NewSelect: ({ title, ariaLabel, value, options, onValueChange, getOptionValue = option => option.id, getOptionLabel = option => option.name }: { title?: string, ariaLabel?: string, value: string, options: Array<Record<string, string>>, onValueChange: (value: string) => void, getOptionValue?: (option: Record<string, string>) => string, getOptionLabel?: (option: Record<string, string>) => string }) =>
      h('select', { 'aria-label': ariaLabel ?? title, value, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }, h('option', { value: '' }), options.map(option => h('option', { key: getOptionValue(option), value: getOptionValue(option) }, getOptionLabel(option)))),
    ReportDateRangePicker: () => null,
    StatusTag: () => null,
    Text: ({ children }: { children: unknown }) => h('span', null, children)
  }
})
jest.mock('./ExpenseDialog', () => ({ ExpenseDialog: () => null }))
jest.mock('./PayExpenseDialog', () => ({ PayExpenseDialog: () => null }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => name !== 'voidExpense' || mockCanVoid }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))

const open = () => { render(<ExpensesView />); fireEvent.click(screen.getByRole('button', { name: '#9' })) }
const write = () => fireEvent.change(screen.getByLabelText('Motivo de la anulación'), { target: { value: 'Pago errado' } })
const confirm = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' })) })

describe('Gastos: anular un pago o el gasto', () => {
  beforeEach(() => { mockVoid.mockReset(); mockNotify.mockReset(); mockSessions = [openSession]; mockCanVoid = true; mockExpense = base })

  it('pago en efectivo: avisa, exige motivo, anula solo ese pago y el gasto vuelve a deberlo', async () => {
    mockVoid.mockResolvedValue({ success: true, expense: { ...base, paid: '0.00', balance: '100.00', payments: [] } })
    open()
    // Con pagos vigentes, el gasto completo todavía no se puede anular.
    expect(screen.queryByRole('button', { name: 'Anular gasto' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Anular el pago #3' }))
    expect(screen.getByText(/El gasto vuelve a deber ese valor. Es definitivo/)).toBeInTheDocument()
    expect(screen.getByText(/vuelve a la caja de donde salió/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sí, anular' })).toBeDisabled()
    expect(mockVoid).not.toHaveBeenCalled()
    write()
    await confirm()
    expect(mockVoid).toHaveBeenCalledWith('e1', 'Pago errado', null, 'p1')
    expect(screen.getByText(/Saldo por pagar: \$ 100/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Anular gasto' })).toBeEnabled()
  })

  it('caja cerrada: hay que elegir la caja abierta que recibe el efectivo', async () => {
    mockVoid.mockResolvedValue({ success: true, expense: base })
    mockSessions = [{ ...openSession, status: 'CLOSED' }, { ...openSession, id: 'c2' }, { ...openSession, id: 'c3' }]
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Anular el pago #3' }))
    write()
    expect(screen.getByRole('button', { name: 'Sí, anular' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Caja donde entra el efectivo'), { target: { value: 'c3' } })
    await confirm()
    expect(mockVoid).toHaveBeenCalledWith('e1', 'Pago errado', 'c3', 'p1')
  })

  it('gasto en efectivo: confirma antes de anular y, sin conexión, conserva lo escrito', async () => {
    mockExpense = { ...base, paymentMode: 'CASH', sessionId: 'c1', payments: [] }
    mockVoid.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: true, expense: null })
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Anular gasto' }))
    expect(screen.getByText(/Es definitivo: el gasto deja de contar/)).toBeInTheDocument()
    write()
    await confirm()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No sabemos si se anuló' }))
    expect(screen.getByLabelText('Motivo de la anulación')).toHaveValue('Pago errado')
    await confirm()
    expect(mockVoid).toHaveBeenLastCalledWith('e1', 'Pago errado', null, null)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('sin permiso no ofrece anular', () => {
    mockCanVoid = false
    open()
    expect(screen.queryByRole('button', { name: /Anular/ })).toBeNull()
  })

  it('si la caja ya había revertido el efectivo lo dice, y el pago anulado sigue a la vista con su motivo', async () => {
    const voided = { ...base, paid: '0.00', balance: '100.00', payments: [], voidedPayments: [{ id: 'p1', number: 3, method: 'CASH', amount: '40.00', accountingDate: '2026-12-21', voidReason: 'Pago errado' }] }
    mockVoid.mockResolvedValue({ success: true, cashReturned: false, expense: voided })
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Anular el pago #3' }))
    write()
    await confirm()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pago anulado', description: expect.stringContaining('no entró dinero de nuevo') }))
    expect(screen.getByRole('list', { name: 'Pagos anulados' })).toHaveTextContent(/Pago #3: .*efectivo · 2026-12-21 · Anulado: Pago errado/)
    expect(screen.getByRole('button', { name: 'Anular gasto' })).toBeEnabled()
  })

  it('cuando el efectivo sí entró no se dice que la caja ya lo había revertido', async () => {
    mockVoid.mockResolvedValue({ success: true, cashReturned: true, expense: { ...base, payments: [] } })
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Anular el pago #3' }))
    write()
    await confirm()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ description: 'El gasto vuelve a deber ese valor.' }))
  })

  it('filtrar por categoría pide solo esa categoría y se puede quitar', () => {
    mockSummary = { total: '100.00', byCategory: [{ categoryKey: 'RENT', categoryLabel: 'Arriendo', documents: 1, total: '100.00' }] }
    render(<ExpensesView />)
    const last = () => (mockUseExpenses.mock.calls.at(-1) as Array<{ categoryKey: string | null }>)[0].categoryKey
    expect(last()).toBeNull()
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'RENT' } })
    expect(last()).toBe('RENT')
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: '' } })
    expect(last()).toBeNull()
    mockSummary = null
  })
})
