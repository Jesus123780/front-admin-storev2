import { buildStockChart } from './stock-chart-model'

const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, entries: 0, sales: 0, refunds: 0, adjustments: 0, net: 0 }))

describe('buildStockChart', () => {
  it('los meses futuros son null y los ajustes conservan el signo', () => {
    const data = months.map(m => (m.month === 11 ? { ...m, entries: 20, sales: 3, adjustments: -13 } : m))
    const statuses = months.map((m) => (m.month < 11 ? 'closed' : m.month === 11 ? 'open' : 'future')) as Array<'closed' | 'open' | 'future'>
    const model = buildStockChart(data, statuses)
    expect(model.series.find(s => s.id === 'adjustments')!.values[10]).toBe(-13)
    expect(model.series[0].values[11]).toBeNull()
    expect(model.totals).toEqual({ entries: 20, sales: 3, refunds: 0, adjustments: -13 })
    expect(model.hasData).toBe(true)
  })

  it('sin movimientos no hay datos', () => {
    expect(buildStockChart(months, months.map(() => 'closed' as const)).hasData).toBe(false)
  })
})
