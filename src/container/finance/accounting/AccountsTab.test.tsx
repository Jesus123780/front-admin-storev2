import {
 fireEvent, render, screen, within
} from '@testing-library/react'
import type { AccountingAccount } from 'npm-pkg-hook'
import React from 'react'

import { MappingsTable } from './AccountsTab'

const mockUpdate = jest.fn(async (): Promise<{ data: object | null, errors?: Array<{ message: string }> }> => ({ data: {} }))
jest.mock('npm-pkg-hook', () => ({
  useAccountingAccounts: () => ({ data: null, error: null }),
  useUpdateAccountingMapping: () => [mockUpdate, { loading: false }]
}))

const account = (id: string, code: string, type: string, concepts: string[], active = true) =>
  ({ id, code, name: `Cuenta ${code}`, type, normalSide: 'CREDIT', systemKey: null, active, concepts }) as unknown as AccountingAccount
const accounts: AccountingAccount[] = [
  account('a-4135', '4135', 'INCOME', ['SALES_REVENUE']),
  account('a-4295', '4295', 'INCOME', []),
  account('a-4299', '4299', 'INCOME', [], false),
  account('a-4235', '4235', 'INCOME', ['DELIVERY_REVENUE']),
  account('a-1105', '1105', 'ASSET', ['COLLECTION_CASH']),
  account('a-1110', '1110', 'ASSET', [])
]

describe('MappingsTable (R7.10)', () => {
  it('solo ofrece cuentas activas del mismo tipo y envía concepto, cuenta y motivo', async () => {
    render(<MappingsTable accounts={accounts} />)
    const select = screen.getByLabelText('Cuenta de Ventas') as HTMLSelectElement
    expect(Array.from(select.options).map(o => o.value)).toEqual(['a-4135', 'a-4295'])
    // H1: una cuenta de otro concepto (4235) no se ofrece; un concepto conciliado no se edita.
    const cashSelect = screen.getByLabelText('Cuenta de Cobros en efectivo') as HTMLSelectElement
    expect(cashSelect).toBeDisabled()
    expect(within(cashSelect.closest('tr') as HTMLElement).getByText('Conciliado')).toBeInTheDocument()
    expect(Array.from(cashSelect.options).map(o => o.value)).toEqual(['a-1105'])
    const save = within(select.closest('tr') as HTMLElement).getByRole('button', { name: 'Guardar' })
    fireEvent.change(select, { target: { value: 'a-4295' } })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Plan del contador' } })
    fireEvent.click(save)
    expect(mockUpdate).toHaveBeenCalledWith({ variables: { input: { concept: 'SALES_REVENUE', accountId: 'a-4295', reason: 'Plan del contador', expectedAccountId: 'a-4135' } } })
    expect(await screen.findByRole('status')).toHaveTextContent('Aplica a los asientos nuevos')
  })

  it.each([
    ['con el motivo del servidor', { data: null, errors: [{ message: 'La cuenta cambió' }] }, 'La cuenta cambió'],
    ['sin datos ni motivo', { data: null }, 'El servidor no confirmó el cambio']
  ])('un rechazo resuelto %s no se anuncia como hecho y conserva lo elegido', async (_name, answer, text) => {
    mockUpdate.mockResolvedValueOnce(answer); render(<MappingsTable accounts={accounts} />)
    const select = screen.getByLabelText('Cuenta de Ventas') as HTMLSelectElement
    fireEvent.change(select, { target: { value: 'a-4295' } }); fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Plan' } })
    fireEvent.click(within(select.closest('tr') as HTMLElement).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('status')).toHaveTextContent(text); expect(screen.queryByText(/Mapeo actualizado/)).not.toBeInTheDocument(); expect(select).toHaveValue('a-4295')
  })

  it('muestra la cuenta de inventario como protegida y rotula el costo de ventas', () => {
    render(<MappingsTable accounts={[
      account('a-1435', '1435', 'ASSET', ['INVENTORY']),
      account('a-1110', '1110', 'ASSET', []),
      account('a-6135', '6135', 'COST', ['COST_OF_SALES'])
    ]} />)
    const select = screen.getByLabelText('Cuenta de Inventario') as HTMLSelectElement
    expect(select).toBeDisabled()
    expect(Array.from(select.options).map(option => option.value)).toEqual(['a-1435'])
    expect(screen.getByLabelText('Cuenta de Costo de ventas')).toBeEnabled()
  })
})
