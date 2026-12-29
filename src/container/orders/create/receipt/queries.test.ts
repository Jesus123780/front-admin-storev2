import { print } from 'graphql'

import { GET_CONFIRMED_RECEIPT } from './queries'

/** `buildPersistedReceipt` exige estos campos de `financials`; si la consulta no los pide el comprobante no se puede emitir. */
describe('GET_CONFIRMED_RECEIPT', () => {
  const text = print(GET_CONFIRMED_RECEIPT)

  it('pide el reparto financiero y la verificación del domicilio', () => {
    expect(text).toMatch(/deliveryVerified/)
    expect(text).toMatch(/deliveryIssues/)
    expect(text).toMatch(/settlement\s*\{[^}]*classification[^}]*checkoutTotal[^}]*thirdPartyPayable[^}]*merchantCost/)
  })
  it('pide el nombre y el importe de cada pago: una venta mixta muestra todos sus medios', () => {
    expect(text).toMatch(/cashPaymentEvidence\s*\{[^}]*paymentKind[^}]*methodNameSnapshot[^}]*amountAppliedMinor/)
  })
})
