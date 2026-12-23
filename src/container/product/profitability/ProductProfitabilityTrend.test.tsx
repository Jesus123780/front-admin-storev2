import { render, screen } from '@testing-library/react'
import type { ProductProfitability, ProductProfitabilityTrendPoint } from 'npm-pkg-hook'
import type { ReactNode } from 'react'

import { ProductProfitabilityStock, supplierCostLine } from './ProductProfitabilityStock'
import { buildProfitabilityTrend, ProductProfitabilityTrend } from './ProductProfitabilityTrend'

const mockTrend = jest.fn()
const mockInventory = jest.fn()
jest.mock('npm-pkg-hook', () => ({
  useProductProfitabilityTrend: (...args: unknown[]) => mockTrend(...args),
  useProductInventory: (...args: unknown[]) => mockInventory(...args)
}))
jest.mock('../insights/RecentStockMovements', () => ({
  RecentStockMovements: ({ movements }: { movements: unknown[] }) => <div>Movimientos: {movements.length}</div>
}))
jest.mock('pkg-components', () => ({
  MetricTrendCard: ({ title, status, children }: { title: string, status: string, children: ReactNode }) => <section data-status={status}><h3>{title}</h3>{children}</section>,
  TrendChart: ({ ariaLabel, labels }: { ariaLabel: string, labels: string[] }) => <figure aria-label={ariaLabel}>{labels.join('|')}</figure>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  TREND_COLORS: { blue: 'b', amber: 'a', green: 'g', violet: 'v' },
  numberFormat: (value: number) => `$${value}`
}))

const point = (month: string, over: Partial<ProductProfitabilityTrendPoint> = {}): ProductProfitabilityTrendPoint => ({
  month, startAt: `${month}-01T05:00:00.000Z`, endAt: `${month}-28T05:00:00.000Z`, units: 2, revenueExTax: 100, cost: 80, profit: 20, marginPct: 20, verdict: 'PROFITABLE', taxedPeriod: false, ...over
})
const POINTS = [
  point('2026-11', { taxedPeriod: true, units: 0, revenueExTax: null, cost: null, profit: null, marginPct: null, verdict: 'UNKNOWN' }),
  point('2026-12', { revenueExTax: 40.5, cost: 39, profit: 1.5, marginPct: 3.7, verdict: 'LOW_MARGIN' })
]

describe('tendencia de rentabilidad del producto', () => {
  beforeEach(() => { mockTrend.mockReturnValue([POINTS, { loading: false, error: undefined, refetch: jest.fn() }]) })

  it('un mes sin datos queda null (hueco), nunca cero; el último mes está abierto', () => {
    const model = buildProfitabilityTrend(POINTS)
    expect(model.money.find(series => series.id === 'profit')?.values).toEqual([null, 1.5])
    expect(model.margin[0].values).toEqual([null, 3.7])
    expect(model.statuses).toEqual(['closed', 'open'])
    expect(model.chips.find(chip => chip.id === 'profit')?.value).toBe('$1.5')
  })

  it('pide 6 meses del producto y muestra los veredictos por mes', () => {
    render(<ProductProfitabilityTrend productId='p1' />)
    expect(mockTrend).toHaveBeenCalledWith('p1', { months: 6 })
    expect(screen.getByText('Rentabilidad por mes')).toBeInTheDocument()
    expect(screen.getByLabelText('Margen bruto por mes')).toBeInTheDocument()
    expect(screen.getAllByText('Sin datos').length).toBeGreaterThan(0)
    expect(screen.getByText('Margen bajo')).toBeInTheDocument()
    expect(screen.getByText(/meses con ventas gravadas quedan sin datos/)).toBeInTheDocument()
  })
})

const diagnosis = (over: Partial<ProductProfitability> = {}): ProductProfitability => ({
  productId: 'p1', productName: 'Pan', verdict: 'PROFITABLE', alert: false, targetMarginPct: null, taxLabel: null, priceIncludesTax: true, supplierName: null,
  period: { startAt: '', endAt: '' },
  unit: { price: 120, base: 100, tax: 20, cost: 80, costSource: 'AVERAGE', profit: 20, marginPct: 20, markupPct: 25, verdict: 'PROFITABLE' },
  history: null, replacement: null, reasons: [], recommendations: [], ...over
})

describe('costo del proveedor y kardex en la pestaña de rentabilidad', () => {
  beforeEach(() => { mockInventory.mockReturnValue({ movements: [{ id: 'm1' }, { id: 'm2' }], loading: false, error: undefined }) })

  it('línea del último costo del proveedor desde el diagnóstico', () => {
    expect(supplierCostLine(null)).toBeNull()
    expect(supplierCostLine(diagnosis({ supplierName: 'Molino', replacement: { cost: 95, profit: 5, marginPct: 5, verdict: 'LOW_MARGIN' } })))
      .toBe('Último costo de Molino: $95, mayor que el costo vigente ($80).')
    expect(supplierCostLine(diagnosis({ unit: { ...diagnosis().unit, costSource: 'SUPPLIER_LAST' } }))).toBe('El costo vigente es el último costo del proveedor: $80.')
    expect(supplierCostLine(diagnosis())).toBe('Sin costo de proveedor registrado para este producto.')
  })

  it('el kardex solo aparece si el producto controla existencias', () => {
    const { rerender } = render(<ProductProfitabilityStock productId='p1' profitability={diagnosis()} stockManaged />)
    expect(screen.getByText('Movimientos: 2')).toBeInTheDocument()
    expect(mockInventory).toHaveBeenLastCalledWith({ pId: 'p1', skip: false, limit: 8 })
    rerender(<ProductProfitabilityStock productId='p1' profitability={diagnosis()} stockManaged={false} />)
    expect(screen.queryByText(/Movimientos/)).not.toBeInTheDocument()
    expect(mockInventory).toHaveBeenLastCalledWith({ pId: 'p1', skip: true, limit: 8 })
  })
})
