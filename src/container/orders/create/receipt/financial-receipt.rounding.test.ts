import {
 buildPreviewReceipt, cashEvidence, cashEvidenceWarning, paymentRows 
} from './financial-receipt'

jest.mock('pkg-components', () => ({
  numberFormat: (value: number) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}))

const quote = {
  mode: 'NONE', currency: 'COP', policyVersion: 1, customerFee: '0.00', providerCost: null,
  posCharge: '0.00', externalCharge: '0.00', merchantRevenue: '0.00', thirdPartyPayable: '0.00', merchantCost: '0.00'
} as const
const input = (cash: Record<string, unknown>) => ({
  cart: [{ unitPrice: 899, ProQuantity: 1, ProPrice: 899, free: false, dataExtra: [] }],
  discountType: 'PERCENT', discountPercent: 0, discountAmount: 0,
  quote, quoteReady: true, paymentMethod: 'Efectivo', paymentKind: 'cash' as const,
  cash: { kind: 'cash', hasItems: true, amountsValid: true, subtotal: 899, delivery: 0, total: 899, canSubmit: true, ...cash }
})

describe('ticket con redondeo de efectivo', () => {
  it('cuadra lo cobrado ($850) con lo recibido y el vuelto; la venta sigue en $899', () => {
    const view = buildPreviewReceipt(input({ payable: 850, rounding: -49, received: 5000, change: 4150 }))
    expect(view.financials.total).toBe(899)
    expect(view.payment).toMatchObject({ rounding: -49, payable: 850, received: 5000, change: 4150 })
    expect(paymentRows(view.payment).map(row => row.label)).toEqual(['Método de pago', 'Redondeo de efectivo', 'Pagado en efectivo', 'Efectivo recibido', 'Vuelto'])
  })

  it('rechaza cifras que no cuadran o un redondeo hacia arriba', () => {
    expect(() => buildPreviewReceipt(input({ payable: 850, rounding: -49, received: 5000, change: 4101 }))).toThrow('efectivo y vuelto')
    expect(() => buildPreviewReceipt(input({ payable: 900, rounding: 1, received: 1000, change: 100 }))).toThrow('Redondeo de efectivo inválido')
  })

  it('sin redondeo el ticket queda como antes', () => {
    const view = buildPreviewReceipt(input({ received: 1000, change: 101 }))
    expect(view.payment).not.toHaveProperty('rounding')
  })

  it('ticket reimpreso: toma redondeo y efectivo de la evidencia solo si cuadra', () => {
    const row = { direction: 'COLLECTION', status: 'CONFIRMED', paymentKind: 'CASH', amountAppliedMinor: '89900', settlementAmountMinor: '85000', roundingDeltaMinor: '-4900', cashTenderedMinor: '500000', cashChangeMinor: '415000' }
    expect(cashEvidence([row], 899, 4150)).toEqual({ received: 5000, rounding: -49, payable: 850 })
    expect(cashEvidence([{ ...row, roundingDeltaMinor: '0', settlementAmountMinor: '89900', cashChangeMinor: '410100' }], 899, 4101)).toEqual({ received: 5000 })
    // Evidencia que no cuadra con la venta o sin permiso: el ticket sigue sin esas líneas.
    expect(cashEvidence([{ ...row, amountAppliedMinor: '90000' }], 899, 4150)).toEqual({})
    expect(cashEvidence([], 899, 4150)).toEqual({})
    expect(cashEvidence([{ ...row, paymentKind: 'CARD' }], 899, 4150)).toEqual({})
  })

  it('avisa en el ticket cuando hay cobro en efectivo pero la evidencia no cuadra', () => {
    const row = { direction: 'COLLECTION', status: 'CONFIRMED', paymentKind: 'CASH', amountAppliedMinor: '90000', settlementAmountMinor: '85000', roundingDeltaMinor: '-4900', cashTenderedMinor: '500000', cashChangeMinor: '415000' }
    expect(cashEvidenceWarning([row], cashEvidence([row], 899, 4150))).toBe('El detalle del efectivo cobrado no se pudo verificar.')
    expect(cashEvidenceWarning([{ ...row, amountAppliedMinor: '89900' }], { received: 5000 })).toBeNull()
    expect(cashEvidenceWarning([], {})).toBeNull()
    expect(cashEvidenceWarning([{ ...row, paymentKind: 'CARD' }], {})).toBeNull()
  })
})
