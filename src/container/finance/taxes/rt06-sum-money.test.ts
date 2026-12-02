/**
 * RT-06 (red team, agente 06) N35: `sumMoney` del reporte de impuestos.
 * Oráculo: suma exacta en centavos hecha a mano; un monto no parseable NO debe volverse 0 en silencio.
 */
import { isTaxedRow, sumMoney } from './helpers'

describe('RT-06 sumMoney', () => {
  it('suma exacta con signo (devoluciones netas)', () => {
    expect(sumMoney(['1900.00', -400.5, '0.10', '0.20'])).toBe(1499.8)
    expect(sumMoney(['-100', '-0.01'])).toBe(-100.01)
  })

  it('isTaxedRow: solo IVA/INC porcentuales gravados', () => {
    expect(isTaxedRow({ family: 'IVA', kind: 'PERCENT', taxCode: 'IVA_19' })).toBe(true)
    expect(isTaxedRow({ family: 'INC', kind: 'PER_UNIT', taxCode: 'INC_BOLSA' })).toBe(false)
  })

  // RT-06-06 (null→0): un monto no parseable desaparece del total sin aviso.
  it('RT-06-06: monto no parseable ("1.234,56", "abc", NaN) no se cuenta como 0 en silencio: la suma es null', () => {
    expect(sumMoney(['1000', '1.234,56'])).toBeNull()
    expect(sumMoney(['1000', 'abc'])).toBeNull()
    expect(sumMoney(['1000', NaN])).toBeNull()
    expect(sumMoney(['1000', '234.56'])).toBe(1234.56)
  })

  it('RT-06-06: null (dato ausente) no se convierte en 0 (index.tsx muestra "—" y un aviso)', () => {
    expect(sumMoney([null])).toBeNull()
    expect(sumMoney([undefined])).toBeNull()
  })
})
