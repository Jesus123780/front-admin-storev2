import {
 render, screen, within 
} from '@testing-library/react'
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

const sale = {
  from: '2026-11-01', to: '2026-11-30', operatingRevenue: '832.41', salesReturns: '0.00', netRevenue: '832.41',
  costOfSales: '0.00', costRecorded: false, grossProfit: '832.41', expenses: '0.00', recordedExpenses: '0.00', productionTransfer: '0.00', operatingProfit: '832.41',
  otherIncome: '0.00', netProfit: '832.41', grossMargin: null, incomplete: true, incompleteReasons: ['sin costo de ventas']
}
/** Fila del estado de resultados (FinancialLedger real): el monto es el <dd> de la fila. */
const amountOf = (label: string) => within(screen.getByLabelText('Estado de resultados', { selector: 'dl' })).getByText(label).closest('[data-effect]')?.querySelector('dd')
/** Montos exactos sin depender del separador decimal del locale. */
const money = (digits: string) => new RegExp(digits.replace('.', '[.,]'))

describe('ProfitTab (R3.04)', () => {
  beforeEach(() => { mockQuery.error = null })

  it('venta INC $899: ingresos y resultado 832,41; sin costo → margen no disponible', () => {
    mockQuery.data = { profitAndLoss: sale }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-11-30' }} />)
    expect(mockQuery.variables).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(amountOf('Ingresos operacionales (ventas y domicilios)')).toHaveTextContent(money('832.41'))
    // H10 (RT-02-01): sin costo no se rotula "Utilidad" y el aviso es visible.
    expect(amountOf('Ingresos menos gastos registrados (sin costo de ventas)')).toHaveTextContent(money('832.41'))
    expect(screen.queryByText(/^Utilidad/)).toBeNull()
    expect(screen.getByText(/^Resultado incompleto \(|unidades vendidas sin costo registrado\)/)).toHaveTextContent('Resultado incompleto (sin costo de ventas)')
    expect(screen.getByText('Sin costo registrado')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Margen bruto' })).toHaveTextContent('No disponible')
    // Deducciones en cero: sin signo de resta, nunca "−$0".
    expect(amountOf('Devoluciones en ventas')).not.toHaveTextContent('−')
    expect(amountOf('Costo de ventas (6)')).not.toHaveTextContent('−')
    expect(screen.queryByText('Costo trasladado a productos preparados')).toBeNull()
  })
  it('la devolución se muestra restando y el margen aparece cuando hay costo', () => {
    mockQuery.data = { profitAndLoss: { ...sale, salesReturns: '832.41', netRevenue: '0.00', costRecorded: true, grossMargin: '51.95', netProfit: '0.00', incomplete: false, incompleteReasons: [] } }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-12-31' }} />)
    expect(amountOf('Devoluciones en ventas')).toHaveTextContent(/^− .*832[.,]41/)
    expect(screen.queryByText('Sin costo registrado')).toBeNull()
    expect(screen.getByRole('group', { name: 'Margen bruto' })).toHaveTextContent('51.95 %')
    expect(amountOf('Utilidad del periodo')).not.toHaveTextContent('−')
    expect(screen.queryByText(/^Resultado incompleto \(/)).toBeNull()
  })
  it('separa el costo trasladado a productos preparados y avisa que puede inflar el resultado', () => {
    mockQuery.data = { profitAndLoss: { ...sale, expenses: '-6444.00', recordedExpenses: '0.00', productionTransfer: '6444.00', netProfit: '7276.41' } }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-11-30' }} />)
    expect(amountOf('Gastos (5)')).toHaveTextContent(money('0.00'))
    expect(amountOf('Costo trasladado a productos preparados')).toHaveTextContent(/6.?444/)
    expect(screen.getByText(/más alto de lo real/)).toBeInTheDocument()
  })
  it('periodo sin ventas: resultado completo, sin etiqueta de costo y margen explicado', () => {
    mockQuery.data = { profitAndLoss: { ...sale, operatingRevenue: '0.00', netRevenue: '0.00', grossProfit: '0.00', operatingProfit: '0.00', netProfit: '0.00', incomplete: false, incompleteReasons: [] } }
    render(<ProfitTab range={{ from: '2026-12-03', to: '2026-12-12' }} />)
    expect(screen.queryByText(/^Resultado incompleto \(/)).toBeNull()
    expect(screen.queryByText('Sin costo registrado')).toBeNull()
    expect(screen.getByText('Utilidad del periodo', { selector: 'dl *' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Margen bruto' })).toHaveTextContent('Sin ingresos netos en el periodo')
  })
  it('costo parcial: aviso, etiqueta de costo parcial y sin margen', () => {
    mockQuery.data = { profitAndLoss: { ...sale, costRecorded: true, costOfSales: '400.00', incomplete: true, incompleteReasons: ['unidades vendidas sin costo registrado'] } }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-11-30' }} />)
    expect(screen.getByText(/^Resultado incompleto \(|unidades vendidas sin costo registrado\)/)).toHaveTextContent('unidades vendidas sin costo registrado')
    expect(screen.getByText('Costo parcial')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Margen bruto' })).toHaveTextContent('Requiere el costo de todas las unidades vendidas')
  })
  it('error del backend visible', () => {
    mockQuery.data = null
    mockQuery.error = { message: 'sin permiso' }
    render(<ProfitTab range={{ from: '2026-11-01', to: '2026-11-30' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('sin permiso')
  })
})
