import { MockedProvider } from '@apollo/client/testing'
import {
 fireEvent, render, screen 
} from '@testing-library/react'

import type { ReactNode } from 'react'

import { EMPLOYEE_SALES_ANALYTICS, EmployeeSalesPanel } from './EmployeeSalesPanel'

jest.mock('pkg-components', () => ({
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
  Button: ({ children, onClick }: { children: ReactNode, onClick: () => void }) => <button type='button' onClick={onClick}>{children}</button>,
  FinancialMetricCard: ({ label, value }: { label: string, value: string }) => <article aria-label={label}>{value}</article>,
  SegmentedControl: ({ ariaLabel, options, value, onChange }: {
    ariaLabel: string
    options: Array<{ value: string, label: string }>
    value: string
    onChange: (value: string) => void
  }) => (
    <div aria-label={ariaLabel} role='radiogroup'>
      {options.map(option => (
        <button aria-checked={option.value === value} key={option.value} role='radio' type='button' onClick={() => { onChange(option.value) }}>
          {option.label}
        </button>
      ))}
    </div>
  ),
  formatExactMoney: (minor: bigint) => minor.toString(),
  TREND_COLORS: { green: 'green', blue: 'blue', red: 'red' },
  RankingChart: ({ ariaLabel, items, showShare }: {
    ariaLabel: string
    items: Array<{ label: string, value: number, detail: string }>
    showShare?: boolean
  }) => (
    <ol aria-label={ariaLabel} data-share={showShare ? 'yes' : 'no'}>
      {items.map(item => <li key={item.label}><span>{item.label}</span><span>{`${item.value}|${item.detail}`}</span></li>)}
    </ol>
  ),
  TrendChart: ({ ariaLabel, labels, series, getTooltipRows }: {
    ariaLabel: string
    labels: string[]
    series: Array<{ label: string, values: number[], unit: string }>
    getTooltipRows?: (index: number) => Array<{ label: string, value: string }>
  }) => (
    <figure aria-label={ariaLabel} data-testid='trend-chart'>
      {labels.map((label, index) => (
        <span key={label}>
          {`${label}|${series[0].label}|${series[0].unit}|${series[0].values[index]}|${getTooltipRows?.(index).map(row => `${row.label}=${row.value}`).join(',') ?? ''}`}
        </span>
      ))}
    </figure>
  )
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
  // Rankings go through the shared RankingChart, with the exact figure as text.
  expect(screen.getByRole('list', { name: 'Productos más vendidos' })).toHaveTextContent('Arepa3|3 unidades')
  expect(screen.getByRole('list', { name: 'Medios de pago' })).toHaveAttribute('data-share', 'yes')
  expect(screen.getByRole('list', { name: /Motivos de devolución/ })).toHaveTextContent('Pedido equivocado1|1 · 1000000')
  // Both time series go through the shared TrendChart: sales as counts, exact amount in the tooltip.
  expect(screen.getByRole('figure', { name: 'Ventas por día' })).toHaveTextContent('|Ventas|count|2|Mercancía=3000000')
  expect(screen.getByRole('figure', { name: 'Ventas por hora' })).toHaveTextContent('14:00|Ventas|count|2|')

  fireEvent.click(screen.getByRole('radio', { name: '7 días' }))
  expect(await screen.findByText(/No hay ventas con cobro confirmado/)).toBeInTheDocument()
  expect(screen.queryByText('Arepa')).toBeNull()
})
