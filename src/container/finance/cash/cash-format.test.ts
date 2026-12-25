import {
 closingTransfer, decimalToMinor, minorToDecimal, reconciliationIssue, suggestedRetained 
} from './cash-format'

const session = { countAtCloseMinor: '17000000', roundingUnitMinor: '5000' }

it('convierte entre centésimas y decimal sin perder precisión', () => {
  for (const minor of ['0', '5', '50', '15000000', '9007199254740993']) {
    expect(decimalToMinor(minorToDecimal(minor))).toBe(BigInt(minor))
  }
  expect(minorToDecimal(null)).toBe('')
})

it('rechaza importes que el servidor tampoco acepta', () => {
  for (const value of ['', ' ', '-1', '1.234', '1e5', 'NaN', 'Infinity', '1,5']) {expect(decimalToMinor(value)).toBeNull()}
})

describe('excedente al cerrar', () => {
  it('es lo contado menos la base que se queda', () => {
    expect(closingTransfer('150000', session)).toBe('2000000')
    expect(closingTransfer('170000.00', session)).toBe('0')
  })
  it('no acepta una base mayor que lo contado, fuera de monedas válidas o sin conteo', () => {
    expect(closingTransfer('170050', session)).toBeNull()
    expect(closingTransfer('100.25', session)).toBeNull()
    expect(closingTransfer('', session)).toBeNull()
    expect(closingTransfer('0', { ...session, countAtCloseMinor: null })).toBeNull()
  })
  it('propone la base sugerida sin superar lo contado', () => {
    expect(suggestedRetained('17000000', '15000000', '5000')).toBe('150000.00')
    expect(suggestedRetained('4000000', '15000000', '5000')).toBe('40000.00')
  })
  it('propone solo importes que se pueden armar con monedas', () => {
    const proposed = suggestedRetained('17000000', '15001234', '5000')
    expect(proposed).toBe('150000.00')
    expect(closingTransfer(proposed, { countAtCloseMinor: '17000000', roundingUnitMinor: '5000' })).toBe('2000000')
  })
})

it('una incidencia sin texto propio se muestra con su código', () => {
  expect(reconciliationIssue('BALANCE_DRIFT')).toMatch(/no coincide/)
  expect(reconciliationIssue('NUEVA')).toBe('Revisar: NUEVA')
})
