import { buildProductSalesChart } from './sales-chart-model'

const month = (m: number, over: Partial<{ unitsSold: number, grossRevenue: number, soldRevenue: number, discountedRevenue: number, refundedUnits: number }> = {}) => ({
  month: m, unitsSold: 0, grossRevenue: 0, discountedRevenue: 0, soldRevenue: 0, refundedUnits: 0, ...over
})
const year = (over: Record<number, ReturnType<typeof month>> = {}) => Array.from({ length: 12 }, (_, i) => over[i + 1] ?? month(i + 1))

describe('buildProductSalesChart', () => {
  it('etiqueta ene.–dic. y marca los meses futuros del año en curso como desconocidos, no cero', () => {
    const model = buildProductSalesChart({ year: 2026, isPartial: true, months: year({ 12: month(12, { unitsSold: 3, grossRevenue: 75000, soldRevenue: 75000, refundedUnits: 3 }) }) }, { year: 2026, month: 11 })
    expect(model.labels[0]).toBe('ene.')
    expect(model.labels[11]).toBe('dic.')
    expect(model.statuses[9]).toBe('closed')
    expect(model.statuses[10]).toBe('open')
    expect(model.statuses[11]).toBe('future')
    expect(model.sold[11]).toBeNull()
    expect(model.sold[10]).toBe(0)
  })

  it('un año pasado está cerrado y los totales se suman en centavos exactos', () => {
    const model = buildProductSalesChart({ year: 2025, isPartial: false, months: year({
      1: month(1, { unitsSold: 1, grossRevenue: 0.1, soldRevenue: 0.1 }),
      2: month(2, { unitsSold: 2, grossRevenue: 0.2, soldRevenue: 0.2 })
    }) }, { year: 2026, month: 12 })
    expect(model.statuses.every(status => status === 'closed')).toBe(true)
    expect(model.totals.gross).toBe(0.3)
    expect(model.totals.units).toBe(3)
    expect(model.hasSales).toBe(true)
  })

  it('un año solo con devoluciones de otro año no se muestra como vacío', () => {
    const only = year({ 3: month(3, { refundedUnits: 2 }) })
    expect(buildProductSalesChart({ year: 2026, isPartial: true, months: only }, { year: 2026, month: 12 }).hasSales).toBe(true)
  })

  it('sin ventas no hay datos', () => {
    expect(buildProductSalesChart({ year: 2026, isPartial: true, months: year() }, { year: 2026, month: 12 }).hasSales).toBe(false)
  })
})
