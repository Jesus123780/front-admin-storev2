import {
 allocateOne, distributeByDueDate, evaluateAllocation, fromMinor, payInFull, shareOf 
} from './allocation'

const invoices = [
  { id: 'b', dueDate: '2026-12-20', balance: '500.00' },
  { id: 'a', dueDate: '2026-11-01', balance: '300.50' },
  { id: 'c', dueDate: '2027-01-15', balance: '1000.00' }
]

describe('distribución de pagos a proveedor', () => {
  it('formatea centavos sin punto flotante', () => {
    expect(fromMinor(BigInt(123456))).toBe('1234.56')
    expect(fromMinor(BigInt(5))).toBe('0.05')
  })

  it('distribuye por vencimiento (más antigua primero) sin superar saldos', () => {
    expect(distributeByDueDate(BigInt(60000), invoices)).toEqual({ a: '300.50', b: '299.50' })
    expect(distributeByDueDate(BigInt(1000000), invoices)).toEqual({ a: '300.50', b: '500.00', c: '1000.00' })
  })

  it('pago parcial: el excedente no asignado es anticipo exacto', () => {
    const result = evaluateAllocation('1000', { a: '300.50', b: '200' }, invoices)
    expect(result.valid).toBe(true)
    expect(fromMinor(result.appliedMinor)).toBe('500.50')
    expect(fromMinor(result.advanceMinor)).toBe('499.50')
    expect(result.applications).toEqual([{ invoiceId: 'b', amount: '200.00' }, { invoiceId: 'a', amount: '300.50' }])
  })

  it('pago total exacto: sin anticipo', () => {
    const { allocation, totalMinor } = payInFull(invoices)
    const result = evaluateAllocation(fromMinor(totalMinor), allocation, invoices)
    expect(result).toMatchObject({ valid: true, formError: null })
    expect(result.advanceMinor).toBe(BigInt(0))
  })

  it('rechaza abonos mayores al saldo, negativos, con más de dos decimales y sumas mayores al pago', () => {
    expect(evaluateAllocation('2000', { a: '300.51' }, invoices).rowErrors.a).toMatch(/Supera el saldo/)
    expect(evaluateAllocation('2000', { a: '-1' }, invoices).rowErrors.a).toMatch(/inválido/)
    expect(evaluateAllocation('2000', { a: '1.234' }, invoices).rowErrors.a).toMatch(/inválido/)
    const over = evaluateAllocation('100', { a: '300' }, invoices)
    expect(over).toMatchObject({ valid: false, formError: 'Lo abonado a facturas supera el valor del pago' })
    expect(evaluateAllocation('0', {}, invoices)).toMatchObject({ valid: false })
    expect(evaluateAllocation('', {}, invoices)).toMatchObject({ valid: false, formError: null })
  })

  it('acepta coma decimal y anticipo puro sin facturas', () => {
    const result = evaluateAllocation('150,25', {}, [])
    expect(result.valid).toBe(true)
    expect(fromMinor(result.advanceMinor)).toBe('150.25')
  })

  it('marcar una factura toma lo libre hasta su saldo', () => {
    expect(allocateOne(invoices[2], { a: '300.50' }, '500', invoices)).toBe('199.50')
    expect(allocateOne(invoices[0], {}, '', invoices)).toBe('500.00')
  })

  it('porcentaje para la barra proporcional', () => {
    expect(shareOf(BigInt(25), BigInt(100))).toBe(25)
    expect(shareOf(BigInt(1), BigInt(0))).toBe(0)
  })
})
