/** Con los campos reales de pkg-components: los dobles de `ExpenseDialog.test.tsx` no reproducen su estado interno. */
import {
 act, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React, { Profiler } from 'react'

import { ExpenseDialog } from './ExpenseDialog'

const mockRegister = jest.fn()
const mockCategories = [{ key: 'RENT', label: 'Arriendo', description: '' }]
const mockSuppliers = [{ id: 't1', name: 'Arriendos SAS' }]
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => 'key-1',
  useCashSessions: () => ({ data: { getCashSessions: [] } }),
  useExpenseCategories: () => ({ items: mockCategories }),
  useExpenseMutations: () => ({ registerExpense: mockRegister, saving: false }),
  useThirdParties: () => ({ items: mockSuppliers, loading: false })
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  const base = '../../../../node_modules/pkg-components/stories'
  return {
    AmountInput: jest.requireActual(`${base}/molecules/Inputs/AmountInput`).AmountInput,
    NewSelect: jest.requireActual(`${base}/molecules/Inputs/InputSelect.js/NewSelect`).NewSelect,
    AwesomeModal: ({ children, onConfirm, confirm, confirmDisabled }: { children: unknown, onConfirm: () => void, confirm: string, confirmDisabled: boolean }) =>
      h('div', { role: 'dialog' }, children, h('button', { disabled: confirmDisabled, onClick: onConfirm, type: 'button' }, confirm)),
    Button: ({ children, onClick, 'aria-label': label }: { children: unknown, onClick: () => void, 'aria-label'?: string }) => h('button', { 'aria-label': label, onClick, type: 'button' }, children),
    getCurrencySymbol: () => '$',
    InputDate: () => null,
    InputHooks: ({ title, value, onChange, 'aria-label': label }: { title: string, value: string, onChange: () => void, 'aria-label'?: string }) => h('input', { 'aria-label': label ?? title, value, onChange }),
    Text: ({ children }: { children: unknown }) => h('span', null, children)
  }
})
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: jest.fn() }) }))

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const category = async (line: number) => {
  const input = screen.getByRole('combobox', { name: `Categoría de la línea ${line}` })
  fireEvent.focus(input); fireEvent.click(input)
  const option = await screen.findByRole('option', { name: /Arriendo/ })
  fireEvent.mouseDown(option); fireEvent.click(option)
}
const send = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar gasto' })) })

describe('Registrar gasto con los campos reales', () => {
  beforeAll(() => { HTMLFormElement.prototype.requestSubmit = function () { fireEvent.submit(this) }; Element.prototype.scrollIntoView = jest.fn() })
  beforeEach(() => { mockRegister.mockReset().mockResolvedValue({ success: true, expense: {} }) })

  it('abierto sin categoría no se vuelve a dibujar sin parar', async () => {
    let commits = 0
    render(<Profiler id='gasto' onRender={() => { commits += 1 }}><ExpenseDialog onClose={jest.fn()} show /></Profiler>)
    await act(async () => { await new Promise(resolve => { setTimeout(resolve, 200) }) })
    expect(commits).toBeLessThan(15)
  })

  it('una abreviatura con residuo decimal llega completa: el IVA no se pierde', async () => {
    render(<ExpenseDialog onClose={jest.fn()} show />)
    await category(1)
    type('Número*', 'F-9'); type('Descripción de la línea 1', 'Local')
    type('Valor de la línea 1', '$2,01m'); type('IVA de la línea 1', '$4,02k')
    await send()
    await waitFor(() => { expect(mockRegister).toHaveBeenCalled() })
    expect(mockRegister.mock.calls[0][1].lines).toEqual([expect.objectContaining({ amount: '2010000.00', taxAmount: '4020.00' })])
    expect(mockRegister.mock.calls[0][1].lines[0]).not.toHaveProperty('id')
  })

  it('al quitar la primera línea, la que queda muestra y envía su propio importe', async () => {
    render(<ExpenseDialog onClose={jest.fn()} show />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar línea' }))
    type('Número*', 'F-9')
    type('Valor de la línea 1', '$100000'); type('Descripción de la línea 2', 'Segunda'); type('Valor de la línea 2', '$200000')
    await category(2)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar la línea 1' }))
    expect((screen.getByLabelText('Valor de la línea 1') as HTMLInputElement).value.replace(/\D/g, '')).toBe('200000')
    await send()
    expect(mockRegister.mock.calls[0][1].lines).toEqual([expect.objectContaining({ description: 'Segunda', amount: '200000.00' })])
  })
})
