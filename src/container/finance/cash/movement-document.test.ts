import { canReverseMovement, documentPlaceOf } from './movement-document'

describe('reverso de un movimiento de caja', () => {
  it.each([
    ['SUPPLIER_PAYMENT', 'SUPPLIER_PAYMENT', /Cuentas por pagar/],
    ['EXPENSE', 'EXPENSE', /Gastos/],
    ['SUPPLIER_PAYMENT', 'EXPENSE_PAYMENT', /Gastos/]
  ])('%s nacido de %s no se revierte en caja y dice dónde se anula', (type, sourceDocument, place) => {
    expect(canReverseMovement({ type, sourceDocument })).toBe(false)
    expect(documentPlaceOf({ type, sourceDocument })).toMatch(place)
  })

  it('lo escrito a mano sigue siendo reversible; ventas y reversos no', () => {
    for (const type of ['MANUAL_IN', 'MANUAL_OUT', 'EXPENSE', 'SUPPLIER_PAYMENT', 'CASH_DROP']) {expect(canReverseMovement({ type, sourceDocument: null })).toBe(true)}
    for (const type of ['SALE', 'REVERSAL', 'OPENING']) {expect(canReverseMovement({ type })).toBe(false)}
    expect(documentPlaceOf({ type: 'REVERSAL', sourceDocument: 'EXPENSE' })).toBeNull()
  })

  it('una propina o una entrega al domiciliario mal digitadas también se revierten', () => {
    for (const type of ['TIP_PAYOUT', 'DELIVERY_PAYOUT']) {expect(canReverseMovement({ type, sourceDocument: null })).toBe(true)}
  })
})
