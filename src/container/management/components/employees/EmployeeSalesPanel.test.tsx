import { MockedProvider } from '@apollo/client/testing'
import {
 fireEvent, render, screen 
} from '@testing-library/react'

import { EMPLOYEE_SALES_ANALYTICS, EmployeeSalesPanel } from './EmployeeSalesPanel'

jest.mock('pkg-components', () => ({
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
  formatExactMoney: (minor: bigint) => minor.toString()
}))

const response = {
  available: true, timezone: 'America/Bogota', from: '2026-11-04', to: '2026-12-03',
  count: 2, merchandiseMinor: '3000000', averageMinor: '1500000',
  byDay: [{ date: '2026-12-03', count: 2, amountMinor: '3000000' }],
  byHour: [{ hour: 14, count: 2 }],
  products: [{ label: 'Arepa', count: 3 }],
  paymentMethods: [{ label: 'Efectivo', count: 2, amountMinor: '3000000' }],
  refunds: { count: 1, sales: 1, amountMinor: '1000000', reasons: [{ label: 'Pedido equivocado', count: 1, amountMinor: '1000000' }] }
}

it('muestra ventas, productos y razones registradas, y vuelve a consultar al cambiar de período', async () => {
  render(
    <MockedProvider addTypename={false} mocks={[
      {
        request: { query: EMPLOYEE_SALES_ANALYTICS, variables: { eId: 'empleado', days: 30 } },
        result: { data: { employeeSalesAnalytics: response } }
      },
      {
        request: { query: EMPLOYEE_SALES_ANALYTICS, variables: { eId: 'empleado', days: 7 } },
        result: { data: { employeeSalesAnalytics: { ...response, count: 0, refunds: null } } }
      }
    ]}>
      <EmployeeSalesPanel eId='empleado' />
    </MockedProvider>
  )

  expect(await screen.findByText('Arepa')).toBeInTheDocument()
  expect(screen.getByText('Pedido equivocado')).toBeInTheDocument()
  expect(screen.getByText('Efectivo')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Ventas por hora' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: '7 días' }))
  expect(await screen.findByText(/No hay ventas con cobro confirmado/)).toBeInTheDocument()
  expect(screen.queryByText('Arepa')).toBeNull()
})
