import { MockedProvider } from '@apollo/client/testing'
import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { ReactNode } from 'react'

import {
 EMPLOYEE_CASH_SESSION, EMPLOYEE_CASH_SESSIONS, EmployeeCashSessions 
} from './EmployeeCashSessions'

jest.mock('pkg-components', () => ({
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
  ContextualEmptyState: ({ title, description }: { title: string, description?: ReactNode }) => <div role='status'>{title} {description}</div>,
  Icon: () => <svg aria-hidden='true' />,
  Skeleton: () => <span aria-hidden='true' />,
  Options: ({ label, active, handleClick, endAdornment, children }: import('pkg-components').OptionsProps) => (
    <div>
      <button aria-expanded={active === true} type='button' onClick={() => { handleClick(0) }}>{label}{endAdornment}</button>
      <div hidden={active !== true}>{children}</div>
    </div>
  ),
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  FinancialMetricCard: ({ label, value }: { label: string, value: string }) => <p><span>{label}</span>{value}</p>,
  formatExactMoney: (minor: bigint) => minor.toString()
}))
jest.mock('npm-pkg-hook', () => ({ getDateFormatter: () => ({ formatDateIntl: (value: string) => value }) }))
jest.mock('./labels', () => ({ formatDateTime: (value: string) => value }))

const session = {
  id: 'session-1', registerName: 'Caja 1', status: 'CLOSED', businessDate: '2026-12-03',
  openedAt: '2026-12-03T12:00:00Z', closedAt: '2026-12-03T21:00:00Z',
  openedByEmployee: true, closedByEmployee: false, approvedByEmployee: false
}

it('consulta el turno solo al abrirlo y muestra los productos, importes y acciones de ese empleado', async () => {
  const trace = jest.fn()
  render(
    <MockedProvider addTypename={false} mocks={[
      {
        request: { query: EMPLOYEE_CASH_SESSIONS, variables: { eId: 'empleado', page: 1 } },
        result: { data: { employeeCashSessions: { sessions: [session], hasMore: false } } }
      },
      {
        request: { query: EMPLOYEE_CASH_SESSION, variables: { eId: 'empleado', sessionId: session.id, page: 1 } },
        result: trace.mockReturnValue({ data: { employeeCashSession: {
          session, traceAvailable: true, productsTruncated: false, hasMore: false,
          summary: { count: 2, merchandiseMinor: '150000', collectedMinor: '155000', refundedMinor: '20000' },
          products: [{ label: 'Arepa', count: 3 }],
          events: [
            { id: 'collection:1', kind: 'COLLECTION', direction: 'IN', at: session.openedAt,
              status: 'CONFIRMED', reference: 'VENTA 1', method: 'Efectivo', reason: null, amountMinor: '155000' },
            { id: 'movement:1', kind: 'MANUAL_OUT', direction: 'OUT', at: session.closedAt,
              status: null, reference: null, method: null, reason: 'Retiro de cambio', amountMinor: '21000' }
          ]
        } } }),
        maxUsageCount: 2
      }
    ]}>
      <EmployeeCashSessions eId='empleado' />
    </MockedProvider>
  )

  const turn = await screen.findByRole('button', { name: /Caja 1/ })
  expect(turn).toHaveTextContent('Participación: Abrió')
  expect(turn).toHaveTextContent('Cerrada')
  expect(trace).not.toHaveBeenCalled()
  fireEvent.click(turn)
  expect(await screen.findByText('Arepa')).toBeInTheDocument()
  expect(screen.getByText('Ventas atribuidas')).toBeInTheDocument()
  expect(screen.getByText('Reembolsado por el empleado')).toBeInTheDocument()
  expect(screen.getByText('Retiro de cambio')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Venta VENTA 1' })).toHaveAttribute('href', '/orders/VENTA%201')
  expect(trace).toHaveBeenCalledTimes(1)

  fireEvent.click(turn)
  expect(screen.queryByText('Arepa')).toBeNull()
  fireEvent.click(turn)
  expect(await screen.findByText('Arepa')).toBeInTheDocument()
  expect(trace).toHaveBeenCalledTimes(2)
})
