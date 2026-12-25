import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import type { FinancialKind } from 'npm-pkg-hook'
import React from 'react'

import { PaymentCatalog } from './PaymentCatalog'

jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    AwesomeModal: ({ children, confirm, onConfirm }: { children: unknown, confirm: string, onConfirm: () => void }) => h('div', { role: 'dialog' }, children, h('button', { onClick: onConfirm }, confirm)),
    ContextualEmptyState: () => null, Icon: () => null, StatusTag: () => null,
    NewSelect: ({ ariaLabel, value, options, onValueChange }: { ariaLabel: string, value: string, options: Array<{ value: string, label: string }>, onValueChange: (value: string) => void }) =>
      h('select', { 'aria-label': ariaLabel, value, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }, options.map(option => h('option', { key: option.value, value: option.value }, option.label)))
  }
})

const onClassify = jest.fn(async () => true)
const change = (from: FinancialKind, to: FinancialKind) => {
  render(<PaymentCatalog disabled={false} methods={[{ payId: 'p', name: 'Nequi', description: null, financialKind: from, state: 'active' }]} onClassify={onClassify} />)
  fireEvent.change(screen.getByRole('combobox'), { target: { value: to } })
}
beforeEach(() => onClassify.mockClear())

it.each<[FinancialKind, FinancialKind, RegExp]>([
  ['DIGITAL_WALLET', 'UNKNOWN', /no se podrá cobrar con este medio, tampoco en los turnos abiertos/],
  ['CASH', 'UNKNOWN', /no se podrá cobrar con este medio, tampoco en los turnos abiertos/],
  ['CARD', 'CASH', /se sumarán al efectivo que debe haber/],
  ['CASH', 'CARD', /no se sumarán al efectivo/]
])('de %s a %s pide confirmar antes de guardar', async (from, to, text) => {
  change(from, to)
  expect(onClassify).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog')).toHaveTextContent(text)
  await act(async () => { fireEvent.click(screen.getByText('Cambiar tipo')) })
  expect(onClassify).toHaveBeenCalledWith('p', to)
})

it('entre medios electrónicos guarda directamente', () => {
  change('CARD', 'BANK_TRANSFER')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(onClassify).toHaveBeenCalledWith('p', 'BANK_TRANSFER')
})
