import { money, percent } from './format'

describe('formato monetario de cuentas por pagar (es-CO, COP)', () => {
  it.each([
    ['0', '$ 0,00'],
    ['100.5', '$ 100,50'],
    ['190400', '$ 190.400,00'],
    ['1250000.75', '$ 1.250.000,75'],
    ['12483336000', '$ 12.483.336.000,00']
  ])('%s → %s', (value, expected) => {
    expect(money(value)).toBe(expected)
  })

  it('acepta centavos en bigint sin confundir unidades', () => {
    expect(money(BigInt(19040000))).toBe('$ 190.400,00')
    expect(money(BigInt(5))).toBe('$ 0,05')
  })

  it('un valor desconocido no se presenta como cero', () => {
    expect(money(null)).toBe('—')
    expect(money(undefined)).toBe('—')
  })

  it('el porcentaje usa el separador decimal del comercio', () => {
    expect(percent(41.77)).toBe('41,8%')
    expect(percent(100)).toBe('100%')
  })
})
