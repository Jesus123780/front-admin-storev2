import { resolveCheckoutAction } from './checkout-action'

const base = {
  busy: false, pendingRecovery: false, hasItems: true, canSubmit: false, cashKnown: true,
  paymentKind: 'cash' as const, deliveryReady: true, cartValid: true, amountsValid: true,
  total: 15000, received: null, missing: 0, confirmationReady: false, confirmed: false, message: 'Ingresa el efectivo recibido.'
}
const money = (value: number) => `$ ${value.toLocaleString('es-CO', { minimumFractionDigits: 2 })}`

describe('resolveCheckoutAction: etiquetas que dicen qué hacer', () => {
  it('sin efectivo: pide ingresarlo', () => {
    expect(resolveCheckoutAction(base)?.label).toBe('Ingresa el efectivo recibido')
  })

  it('efectivo insuficiente: dice cuánto falta', () => {
    expect(resolveCheckoutAction({ ...base, received: 10000, missing: 5000, formatMoney: money })?.label)
      .toBe('Faltan $ 5.000,00 para completar el pago')
    expect(resolveCheckoutAction({ ...base, received: 10000, missing: 5000 })?.label).toBe('Completa el efectivo recibido')
  })

  it('pago listo sin confirmar: pide confirmar la recepción', () => {
    expect(resolveCheckoutAction({ ...base, received: 15000, confirmationReady: true })?.label).toBe('Confirma que recibiste el pago')
    expect(resolveCheckoutAction({ ...base, total: 0, received: null, confirmationReady: true })?.label).toBe('Confirma la venta sin cobro')
  })

  it('sin medio de pago o entrega incompleta', () => {
    expect(resolveCheckoutAction({ ...base, paymentKind: 'unknown' })?.label).toBe('Selecciona un medio de pago')
    expect(resolveCheckoutAction({ ...base, deliveryReady: false })?.label).toBe('Completa los datos de entrega')
  })

  it('nunca autoriza: con la venta lista no hay acción', () => {
    expect(resolveCheckoutAction({ ...base, canSubmit: true })).toBeUndefined()
  })
})
