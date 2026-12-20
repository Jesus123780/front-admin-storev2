import {
  autoGranularity, bucketPurchaseTrend, bucketRange, hasTrendMovements
} from './purchase-trend-buckets'

const day = (date: string, purchases = '0.00', credits = '0.00') => ({ date, purchases, credits, net: (Number(purchases) - Number(credits)).toFixed(2) })

describe('agrupación de la tendencia de compras', () => {
  it('granularidad según el largo del periodo', () => {
    expect(autoGranularity(18)).toBe('day')
    expect(autoGranularity(90)).toBe('week')
    expect(autoGranularity(366)).toBe('month')
  })

  it('suma exacta en centavos por semana ISO y por mes', () => {
    const items = [day('2026-12-13', '0.10'), day('2026-12-14', '0.20', '0.05'), day('2026-12-20', '0.70'), day('2026-12-21', '1.00')]
    const weeks = bucketPurchaseTrend(items, 'week')
    expect(weeks.keys).toEqual(['2026-12-07', '2026-12-14', '2026-12-21'])
    expect(weeks.purchases).toEqual([0.1, 0.9, 1])
    expect(weeks.net).toEqual([0.1, 0.85, 1])
    expect(bucketPurchaseTrend(items, 'month')).toMatchObject({ keys: ['2026-12'], purchases: [2], credits: [0.05] })
  })

  it('distingue un periodo sin movimientos de uno con neto cero', () => {
    expect(bucketPurchaseTrend([day('2026-12-01'), day('2026-12-02')], 'day').hasMovements).toBe(false)
    const compensated = bucketPurchaseTrend([day('2026-12-01', '50.00', '50.00')], 'day')
    expect(compensated).toMatchObject({ hasMovements: true, net: [0] })
  })
})

describe('exploración y comparación de la tendencia', () => {
  const period = { from: '2026-12-03', to: '2026-12-19' }

  it('rango de un punto recortado al periodo', () => {
    expect(bucketRange('2026-12-10', 'day', period)).toEqual({ from: '2026-12-10', to: '2026-12-10' })
    expect(bucketRange('2026-11-30', 'week', period)).toEqual({ from: '2026-12-03', to: '2026-12-06' })
    expect(bucketRange('2026-12-14', 'week', period)).toEqual({ from: '2026-12-14', to: '2026-12-19' })
    expect(bucketRange('2026-02', 'month', { from: '2026-01-15', to: '2026-03-10' })).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })

  it('movimientos aunque el neto sea cero', () => {
    expect(hasTrendMovements([day('2026-12-01')])).toBe(false)
    expect(hasTrendMovements([day('2026-12-01', '50.00', '50.00')])).toBe(true)
  })
})
