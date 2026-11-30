import {
  computeStockInsights, parseQuantity, suggestMaximum, suggestMinimum
} from './stockMath'

describe('stockMath', () => {
  it('parseQuantity acepta solo enteros >= 0', () => {
    expect(parseQuantity('12')).toBe(12)
    expect(parseQuantity(' 0 ')).toBe(0)
    expect(parseQuantity('-1')).toBeNull()
    expect(parseQuantity('1.5')).toBeNull()
    expect(parseQuantity('')).toBeNull()
  })

  it('suggestMinimum es el 20% redondeado hacia arriba', () => {
    expect(suggestMinimum(0)).toBe(0)
    expect(suggestMinimum(1)).toBe(1)
    expect(suggestMinimum(50)).toBe(10)
    expect(suggestMinimum(51)).toBe(11)
  })

  it('suggestMaximum cubre stock actual y 3x el mínimo', () => {
    expect(suggestMaximum(0, 0)).toBe(1)
    expect(suggestMaximum(10, 5)).toBe(15)
    expect(suggestMaximum(40, 5)).toBe(40)
  })

  it('computeStockInsights calcula alerta, reposición y porcentaje', () => {
    const insights = computeStockInsights(30, 10, 50)
    expect(insights.status).toBe('normal')
    expect(insights.sellableBeforeAlert).toBe(20)
    expect(insights.toRestock).toBe(20)
    expect(insights.percentOfMax).toBe(60)

    expect(computeStockInsights(5, 10, null)).toMatchObject({ status: 'low', isLow: true, toRestock: null })
    expect(computeStockInsights(0, 10, 50).status).toBe('empty')
    expect(computeStockInsights(60, 10, 50)).toMatchObject({ status: 'exceeded', overMax: 10, percentOfMax: 100 })
  })
})
