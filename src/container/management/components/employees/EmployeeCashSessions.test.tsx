import { MockedProvider } from '@apollo/client/testing'
import {
 fireEvent, render, screen 
} from '@testing-library/react'

import {
 EMPLOYEE_CASH_SESSION, EMPLOYEE_CASH_SESSIONS, EmployeeCashSessions 
} from './EmployeeCashSessions'

jest.mock('pkg-components', () => ({
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
  formatExactMoney: (minor: bigint) => minor.toString()
}))
jest.mock('./labels', () => ({ formatDateTime: (value: string) => value }))

const session = {
  id: 'session-1', registerName: 'Caja 1', status: 'CLOSED', businessDate: '2026-12-03',
  openedAt: '2026-12-03T12:00:00Z', closedAt: '2026-12-03T21:00:00Z',
  openedByEmployee: true, closedByEmployee: false, approvedByEmployee: false
}

it('abre un turno y muestra los productos, importes y acciones de ese empleado', async () => {
  render(
    <MockedProvider addTypename={false} mocks={[
      {
        request: { query: EMPLOYEE_CASH_SESSIONS, variables: { eId: 'empleado', page: 1 } },
        result: { data: { employeeCashSessions: { sessions: [session], hasMore: false } } }
      },
      {
        request: { query: EMPLOYEE_CASH_SESSION, variables: { eId: 'empleado', sessionId: session.id, page: 1 } },
        result: { data: { employeeCashSession: {
          session, traceAvailable: true, productsTruncated: false, hasMore: false,
          summary: { count: 2, merchandiseMinor: '150000', collectedMinor: '155000', refundedMinor: '20000' },
          products: [{ label: 'Arepa', count: 3 }],
          events: [
            { id: 'collection:1', kind: 'COLLECTION', direction: 'IN', at: session.openedAt,
              status: 'CONFIRMED', reference: 'VENTA 1', method: 'Efectivo', reason: null, amountMinor: '155000' },
            { id: 'movement:1', kind: 'MANUAL_OUT', direction: 'OUT', at: session.closedAt,
              status: null, reference: null, method: null, reason: 'Retiro de cambio', amountMinor: '21000' }
          ]
        } } }
      }
    ]}>
      <EmployeeCashSessions eId='empleado' />
    </MockedProvider>
  )

  fireEvent.click(await screen.findByRole('button', { name: /Caja 1/ }))
  expect(await screen.findByText('Arepa')).toBeInTheDocument()
  expect(screen.getByText('Ventas atribuidas')).toBeInTheDocument()
  expect(screen.getByText('Reembolsado por el empleado')).toBeInTheDocument()
  expect(screen.getByText('Retiro de cambio')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Venta VENTA 1' })).toHaveAttribute('href', '/orders/VENTA%201')
})
