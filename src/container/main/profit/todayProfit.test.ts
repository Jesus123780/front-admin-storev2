import type { SalesTrend } from 'npm-pkg-hook'

import { buildTodayProfit } from './todayProfit'

type Hour = { profit: number | null, orders?: number, refunds?: number, status?: 'closed' | 'open' | 'future' }

const point = ({ profit, orders = 0, refunds = 0, status = 'closed' }: Hour, hour = 0) => {
  const bucket = `2026-12-26T${String(hour).padStart(2, '0')}:00`
  return { bucket, orders, refundCount: refunds, status, metrics: [{ id: 'gross_profit', value: profit }] }
}

const trendOf = (hours: Hour[], previous: Hour[], profit: number | null, coverage = { soldUnits: 10, unknownCostUnits: 0 }) => ({
  points: hours.map((hour, index) => point(hour, index)),
  previousPoints: previous.map((hour, index) => point(hour, index)),
  metrics: [{ id: 'gross_profit', value: profit, previous: 9999, changePct: -80 }, { id: 'gross_margin', value: 30 }],
  coverage
}) as unknown as SalesTrend

const future: Hour = { profit: null, status: 'future' }

describe('Ganancia de hoy', () => {
  it('acumula por hora hasta ahora, sin las horas futuras ni la madrugada vacía', () => {
    const today = buildTodayProfit(trendOf(
      [{ profit: 0 }, { profit: 0 }, { profit: 100.1, orders: 1 }, { profit: 200.2, orders: 2, status: 'open' }, future], [], 300.3
    ))
    expect(today).toMatchObject({ profit: 300.3, margin: 30, series: [0, 100.1, 300.3], hasMovement: true, notice: null, change: null })
  })

  it('la hora en curso no se compara: la de ayer ya trae la hora entera', () => {
    // Ayer 100 en la hora terminada y 50 a las 10:50; hoy 105 y son las 10:05.
    const today = buildTodayProfit(trendOf([{ profit: 105, orders: 1 }, { profit: 7, orders: 1, status: 'open' }, future], [{ profit: 100 }, { profit: 50 }], 112))
    expect(today).toMatchObject({ profit: 112, change: 5, comparedUntil: '1:00 a. m.' })
  })

  it('compara con ayer hasta la misma hora, no con el día completo', () => {
    const today = buildTodayProfit(trendOf(
      [{ profit: 150, orders: 1 }, { profit: 0, status: 'open' }, future], [{ profit: 100 }, { profit: 0 }, { profit: 5000 }], 150
    ))
    expect(today?.change).toBe(50)
  })

  it('una pérdida queda negativa y mejora frente a una pérdida mayor de ayer', () => {
    const today = buildTodayProfit(trendOf([{ profit: 0 }, { profit: -50, orders: 1 }], [{ profit: -100 }, { profit: 0 }], -50))
    expect(today).toMatchObject({ profit: -50, series: [0, -50], change: 50 })
  })

  it('sin costo conocido no hay cifra ni gráfica: explica cuántas unidades faltan', () => {
    const today = buildTodayProfit(trendOf([{ profit: null, orders: 1 }], [{ profit: 100 }], null, { soldUnits: 20, unknownCostUnits: 3 }))
    expect(today).toMatchObject({ profit: null, series: [], change: null, notice: '3 de 20 unidades vendidas (o insumos) sin costo registrado.' })
  })

  it('sin costo conocido entrega las ventas acumuladas; con ganancia no', () => {
    const trend = trendOf([{ profit: 0 }, { profit: 0 }, { profit: null, orders: 1 }, { profit: null, orders: 1, status: 'open' }, future], [], null)
    trend.points.forEach((item, index) => { item.revenue = [0, 0, 5000, 10000, 0][index] })
    expect(buildTodayProfit(trend)).toMatchObject({ series: [], salesSeries: [0, 5000, 15000] })
    const first = trendOf([{ profit: null, orders: 1, status: 'open' }, future], [], null)
    first.points[0].revenue = 5000
    expect(buildTodayProfit(first)?.salesSeries).toEqual([0, 5000])
    expect(buildTodayProfit(trendOf([{ profit: 10, orders: 1 }], [], 10))?.salesSeries).toEqual([])
  })

  it('sin costo solo en una devolución también lo explica', () => {
    const today = buildTodayProfit(trendOf([{ profit: null, refunds: 1 }], [], null, { soldUnits: 0, unknownCostUnits: 0 }))
    expect(today?.notice).toBe('Hay productos vendidos o devueltos sin costo registrado.')
  })

  it('no compara si ayer no se conoce el costo', () => {
    expect(buildTodayProfit(trendOf([{ profit: 10, orders: 1 }], [{ profit: null }], 10))?.change).toBeNull()
  })

  it('separa del costo la diferencia de precio del proveedor', () => {
    const trend = trendOf([{ profit: 0 }, { profit: 108, orders: 1 }], [], 108)
    trend.metrics?.push({ id: 'net_cogs', value: 92 } as never, { id: 'purchase_cost_adjustments', value: 12 } as never)
    expect(buildTodayProfit(trend)).toMatchObject({ profit: 108, cost: 80, supplierAdjustment: 12 })
  })

  it('informa el domicilio que ya viene sumado en la ganancia', () => {
    const trend = trendOf([{ profit: 0 }, { profit: 70, orders: 1 }], [], 70)
    expect(buildTodayProfit(trend)?.delivery).toBe(0)
    trend.metrics?.push({ id: 'delivery_income', value: 40 } as never)
    expect(buildTodayProfit(trend)).toMatchObject({ profit: 70, delivery: 40 })
  })

  it('una factura del proveedor sin ventas en el día también mueve la gráfica', () => {
    expect(buildTodayProfit(trendOf([{ profit: 0 }, { profit: -20 }], [], -20))).toMatchObject({ profit: -20, series: [0, -20], hasMovement: true })
  })

  it('no compara contra una base casi nula de ayer', () => {
    expect(buildTodayProfit(trendOf([{ profit: 5000, orders: 1 }], [{ profit: 1 }], 5000))?.change).toBeNull()
  })

  it('sin movimiento es cero y sin gráfica; sin respuesta no hay modelo', () => {
    expect(buildTodayProfit(trendOf([{ profit: 0 }, { profit: 0, status: 'open' }], [], 0))).toMatchObject({ profit: 0, series: [], hasMovement: false })
    expect(buildTodayProfit(undefined)).toBeNull()
  })
})
