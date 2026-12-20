import {
  balanceComposition, comparePeriods, isPositive, previousRange
} from './invoice-kpis'

describe('previousRange', () => {
  it('toma el periodo inmediatamente anterior de igual duración', () => {
    expect(previousRange({ from: '2026-12-01', to: '2026-12-19' })).toEqual({ from: '2026-11-12', to: '2026-11-30' })
    expect(previousRange({ from: '2026-03-01', to: '2026-03-01' })).toEqual({ from: '2026-02-28', to: '2026-02-28' })
  })
})

describe('comparePeriods', () => {
  const range = { from: '2026-11-12', to: '2026-11-30' }
  it('calcula la variación con los totales exactos', () => {
    expect(comparePeriods('1120.00', '1000.00', range)).toMatchObject({ direction: 'up', label: expect.stringMatching(/^\+12 % vs\. /) })
    expect(comparePeriods('900', '1000', range)).toMatchObject({ direction: 'down', label: expect.stringMatching(/^−10 % vs\. /) })
    expect(comparePeriods('1000.04', '1000.00', range)).toMatchObject({ direction: 'flat', label: expect.stringMatching(/^Igual que /) })
  })
  it('no compara sin una base fiable', () => {
    expect(comparePeriods('500.00', '0.00', range)).toBeNull()
    expect(comparePeriods('-10.00', '100.00', range)).toBeNull()
    expect(comparePeriods('100.00', '-5.00', range)).toBeNull()
    expect(comparePeriods('abc', '100.00', range)).toBeNull()
  })
})

describe('balanceComposition', () => {
  it('reparte el total sin sumar vencido ni próximos otra vez', () => {
    expect(balanceComposition('1000.00', '300.00', '200.50')).toEqual({ overdue: 30000, dueSoon: 20050, rest: 49950 })
  })
  it('sin saldo no dibuja composición y nunca deja un resto negativo', () => {
    expect(balanceComposition('0.00', '0.00', '0.00')).toBeNull()
    expect(balanceComposition('100.00', '80.00', '40.00')).toEqual({ overdue: 8000, dueSoon: 4000, rest: 0 })
  })
})

describe('isPositive', () => {
  it('distingue cero, negativos e inválidos', () => {
    expect(isPositive('0.01')).toBe(true)
    expect(isPositive('0.00')).toBe(false)
    expect(isPositive('-3')).toBe(false)
    expect(isPositive(null)).toBe(false)
  })
})
