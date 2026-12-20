import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
 render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import {
 GET_MONEY_ALERTS, MoneyAlertsNotice, moneyAlertText 
} from './MoneyAlertsNotice'

jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components'),
  AlertInfo: ({ title, message, type, role }: { title?: string, message: string, type: string, role: string }) => (
    <div data-type={type} role={role}><strong>{title}</strong><p>{message}</p></div>
  )
}))

const BANK = { __typename: 'MoneyAlert', code: 'BANK_OVERDRAWN', accountId: 'a-bank', accountCode: '111005', balance: '-51000.00' }
const PENDING = { __typename: 'MoneyAlert', code: 'PENDING_SETTLEMENT', accountId: 'a-pend', accountCode: '138095', balance: '64260.00' }

const mock = (variables: Record<string, unknown>, alerts: unknown[]): MockedResponse => ({
  request: { query: GET_MONEY_ALERTS, variables },
  result: { data: { moneyAlerts: alerts } }
})

describe('MoneyAlertsNotice (B-01)', () => {
  it('muestra banco negativo y fondos pendientes como avisos separados, sin sumarlos', async () => {
    render(
      <MockedProvider addTypename mocks={[mock({ to: '2026-12-31', accountId: null }, [BANK, PENDING])]}>
        <MoneyAlertsNotice refreshKey='1' to='2026-12-31' />
      </MockedProvider>
    )
    const bank = await screen.findByText('Banco en negativo (111005)')
    expect(bank.closest('[data-type]')).toHaveAttribute('data-type', 'warning')
    const pending = screen.getByText('Fondos pendientes de liquidación (138095)')
    expect(pending.closest('[data-type]')).toHaveAttribute('data-type', 'info')
    expect(screen.getByText(/No es saldo disponible en bancos/)).toBeInTheDocument()
    // Ninguna cifra combinada (64.260 − 51.000 = 13.260 ni 115.260).
    expect(screen.queryByText(/13\.260|115\.260/)).toBeNull()
    expect(screen.getByRole('group', { name: 'Avisos de cuentas de dinero' })).toBeInTheDocument()
  })

  it('no muestra nada cuando no hay avisos', async () => {
    const { container } = render(
      <MockedProvider addTypename mocks={[mock({ to: '2026-12-31', accountId: 'a-inv' }, [])]}>
        <MoneyAlertsNotice accountId='a-inv' refreshKey='1' to='2026-12-31' />
      </MockedProvider>
    )
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('vuelve a consultar cuando la vista que lo contiene recibe datos nuevos', async () => {
    const mocks = [
      mock({ to: '2026-12-31', accountId: 'a-bank' }, [{ ...BANK, balance: '-50000.00' }]),
      mock({ to: '2026-12-31', accountId: 'a-bank' }, [BANK])
    ]
    const view = (key: string) => (
      <MockedProvider addTypename mocks={mocks}>
        <MoneyAlertsNotice accountId='a-bank' refreshKey={key} to='2026-12-31' />
      </MockedProvider>
    )
    const { rerender } = render(view('-50000.00|1'))
    expect(await screen.findByText(/50\.000/)).toBeInTheDocument()
    rerender(view('-51000.00|2'))
    expect(await screen.findByText(/51\.000/)).toBeInTheDocument()
  })

  it('el texto del banco no llama «disponible» a ningún saldo', () => {
    expect(moneyAlertText(BANK as never).message).toMatch(/No es dinero disponible/)
    expect(moneyAlertText(PENDING as never).message).toMatch(/No es saldo disponible en bancos/)
  })
})
