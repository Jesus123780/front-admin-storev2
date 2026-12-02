import { render, screen } from '@testing-library/react'
import React from 'react'

import { ProfitTab } from './ProfitTab'

const mockQuery: { data: unknown, error: unknown, variables?: unknown } = { data: null, error: null }
jest.mock('@apollo/client', () => ({
  gql: (parts: TemplateStringsArray) => parts.join(''),
  useQuery: (_doc: unknown, options: { variables: unknown }) => {
    mockQuery.variables = options.variables
    return { data: mockQuery.data, error: mockQuery.error }
  }
}))
jest.mock('pkg-components', () => ({ formatExactMoney: (value: string) => `$${value}` }))

const sale = {
  from: '2026-11-01', to: '2026-11-30', operatingRevenue: '832.41', salesReturns: '0.00', netRevenue: '832.41',
  costOfSales: '0.00', costRecorded: false, grossProfit: '832.41', expenses: '0.00', operatingProfit: '832.41',
  otherIncome: '0.00', netProfit: '832.41', grossMargin: null, incomplete: true, incompleteReasons: ['sin costo de ventas']
}
const amountOf = (label: string) => screen.getByText(label).closest('tr')?.querySelector('td:last-child')

describe('ProfitTab (R3.04)', () => {
  beforeEach(() => { mockQuery.error = null })

  it('venta INC $899: ingresos y utilidad 832,41; sin costo → margen no disponible', () => {
    mockQuery.data = { profitAndLoss: sale }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-11-30' }} />)
    expect(mockQuery.variables).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(amountOf('Ingresos operacionales (ventas y domicilios)')).toHaveTextContent('$832.41')
    // H10 (RT-02-01): sin costo no se rotula "Utilidad" y el aviso es visible.
    expect(amountOf('Ingresos menos gastos registrados (sin costo de ventas)')).toHaveTextContent('$832.41')
    expect(screen.queryByText(/^Utilidad/)).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Resultado incompleto (sin costo de ventas)')
    expect(screen.getByText('Costo de ventas (6) — sin costo registrado')).toBeInTheDocument()
    expect(screen.getByText(/Margen bruto: no disponible/)).toBeInTheDocument()
    // Deducciones en cero: "$0", nunca "-$0".
    expect(amountOf('Devoluciones en ventas')).toHaveTextContent(/^\$0(\.00)?$/)
    expect(amountOf('Costo de ventas (6) — sin costo registrado')).toHaveTextContent(/^\$0(\.00)?$/)
  })

  it('la devolución se muestra restando y el margen aparece cuando hay costo', () => {
    mockQuery.data = { profitAndLoss: { ...sale, salesReturns: '832.41', netRevenue: '0.00', costRecorded: true, grossMargin: '51.95', netProfit: '0.00', incomplete: false, incompleteReasons: [] } }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-12-31' }} />)
    expect(amountOf('Devoluciones en ventas')).toHaveTextContent('$-832.41')
    expect(screen.getByText('Costo de ventas (6)')).toBeInTheDocument()
    expect(screen.getByText(/Margen bruto: 51.95 %/)).toBeInTheDocument()
    expect(amountOf('Utilidad del periodo')).toHaveTextContent('$0.00')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('error del backend visible', () => {
    mockQuery.data = null
    mockQuery.error = { message: 'sin permiso' }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-11-30' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('sin permiso')
  })
})
