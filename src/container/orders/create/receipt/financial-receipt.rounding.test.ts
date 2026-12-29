import {
 buildPreviewReceipt, cashEvidence, cashEvidenceWarning, paymentRows, splitEvidence 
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

  it('rechaza cifras que no cuadran, en cualquier sentido', () => {
    expect(() => buildPreviewReceipt(input({ payable: 850, rounding: -49, received: 5000, change: 4101 }))).toThrow('efectivo y vuelto')
    expect(() => buildPreviewReceipt(input({ payable: 900, rounding: 1, received: 1000, change: 101 }))).toThrow('efectivo y vuelto')
    // El redondeo declarado no explica la diferencia entre la venta y lo cobrado.
    expect(() => buildPreviewReceipt(input({ payable: 900, rounding: 2, received: 1000, change: 100 }))).toThrow('redondeo de efectivo')
    expect(() => buildPreviewReceipt(input({ payable: 850, rounding: -48, received: 5000, change: 4150 }))).toThrow('redondeo de efectivo')
    expect(() => buildPreviewReceipt(input({ payable: 900, rounding: Number.NaN, received: 1000, change: 100 }))).toThrow('Redondeo de efectivo inválido')
  })

  it('redondeo hacia arriba (a favor del comercio): cobra $900, la venta sigue en $899', () => {
    const view = buildPreviewReceipt(input({ payable: 900, rounding: 1, received: 1000, change: 100 }))
    expect(view.financials.total).toBe(899)
    expect(view.canConfirm).toBe(true)
    expect(view.payment).toMatchObject({ rounding: 1, payable: 900, received: 1000, change: 100 })
    expect(paymentRows(view.payment).find(row => row.label === 'Redondeo de efectivo')?.value).toMatch(/^\+ /)
  })

  it('caso reportado: $27.000,40 con moneda mínima de $50 cuadra en los dos sentidos', () => {
    const sale = { cart: [{ unitPrice: 17000.4, ProQuantity: 1, ProPrice: 17000.4, free: false, dataExtra: [] }, { unitPrice: 10000, ProQuantity: 1, ProPrice: 10000, free: false, dataExtra: [] }] }
    const cash = (extra: Record<string, unknown>) => ({ ...input({}), ...sale, cash: { ...input({}).cash, subtotal: 27000.4, total: 27000.4, ...extra } })
    const up = buildPreviewReceipt(cash({ payable: 27050, rounding: 49.6, received: 30000, change: 2950 }))
    expect(up.financials.total).toBe(27000.4)
    expect(up.payment).toMatchObject({ rounding: 49.6, payable: 27050, change: 2950 })
    const down = buildPreviewReceipt(cash({ payable: 27000, rounding: -0.4, received: 30000, change: 3000 }))
    expect(down.payment).toMatchObject({ rounding: -0.4, payable: 27000, change: 3000 })
  })

  it('exhaustivo: todo total de $0,01 a $150,00 (centavo a centavo) cuadra en ambos sentidos con moneda de $50', () => {
    const UNIT = 5000
    let checked = 0
    for (let total = 1; total <= 15000; total++) {
      const rest = total % UNIT
      if (rest === 0) { continue }
      const lower = total - rest, upper = lower + UNIT
      for (const payable of [lower, upper]) {
        // Hacia abajo nunca deja el cobro en $0.
        if (payable === 0) { continue }
        const rounding = (payable - total) / 100, received = upper + UNIT, change = (received - payable) / 100
        const price = total / 100
        const view = buildPreviewReceipt({
          ...input({}),
          cart: [{ unitPrice: price, ProQuantity: 1, ProPrice: price, free: false, dataExtra: [] }],
          cash: { kind: 'cash', hasItems: true, amountsValid: true, canSubmit: true, subtotal: price, delivery: 0, total: price, payable: payable / 100, rounding, received: received / 100, change }
        })
        // Identidades del cobro, en centavos enteros: cobrado = venta + redondeo; recibido = cobrado + vuelto;
        // el cobro es múltiplo de la moneda y el ajuste es menor que ella.
        const cents = (value: number | null | undefined) => Math.round(Number(value) * 100)
        expect(cents(view.financials.total)).toBe(total)
        expect(cents(view.payment.payable)).toBe(cents(view.financials.total) + cents(view.payment.rounding))
        expect(cents(view.payment.received)).toBe(cents(view.payment.payable) + cents(view.payment.change))
        expect(cents(view.payment.payable) % UNIT).toBe(0)
        expect(Math.abs(cents(view.payment.rounding))).toBeLessThan(UNIT)
        checked++
      }
    }
    // 15.000 totales − 3 exactos = 14.997; ×2 sentidos − 4.999 (hacia abajo daría $0) = 24.995.
    expect(checked).toBe(24995)
  })

  it('sin redondeo el ticket queda como antes', () => {
    const view = buildPreviewReceipt(input({ received: 1000, change: 101 }))
    expect(view.payment).not.toHaveProperty('rounding')
  })

  it('ticket reimpreso: toma redondeo y efectivo de la evidencia solo si cuadra', () => {
    const row = { direction: 'COLLECTION', status: 'CONFIRMED', paymentKind: 'CASH', amountAppliedMinor: '89900', settlementAmountMinor: '85000', roundingDeltaMinor: '-4900', cashTenderedMinor: '500000', cashChangeMinor: '415000' }
    expect(cashEvidence([row], 899, 4150)).toEqual({ received: 5000, rounding: -49, payable: 850 })
    expect(cashEvidence([{ ...row, roundingDeltaMinor: '0', settlementAmountMinor: '89900', cashChangeMinor: '410100' }], 899, 4101)).toEqual({ received: 5000 })
    // Hacia arriba: cobró $900 por una venta de $899.
    expect(cashEvidence([{ ...row, roundingDeltaMinor: '100', settlementAmountMinor: '90000', cashChangeMinor: '410000' }], 899, 4100)).toEqual({ received: 5000, rounding: 1, payable: 900 })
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

describe('ticket de una venta con varios medios', () => {
  const part = (over: Record<string, unknown>) => ({ direction: 'COLLECTION', status: 'CONFIRMED', ...over })
  const nequi = part({ paymentKind: 'DIGITAL_WALLET', methodNameSnapshot: 'Nequi', amountAppliedMinor: '5500000', settlementAmountMinor: '5500000' })
  const cash = part({ paymentKind: 'CASH', methodNameSnapshot: 'Efectivo', amountAppliedMinor: '3000000', settlementAmountMinor: '3000000', roundingDeltaMinor: '0', cashTenderedMinor: '5000000', cashChangeMinor: '2000000' })

  it('muestra cuánto entró por cada medio, con el recibido y el vuelto del efectivo', () => {
    const split = splitEvidence([nequi, cash], 85000)!
    expect(split).toMatchObject({ name: 'Efectivo + Nequi', change: 20000, received: 50000, parts: [{ name: 'Efectivo', amount: 30000 }, { name: 'Nequi', amount: 55000 }] })
    expect(paymentRows({ kind: 'cash', reportedChange: null, warning: null, ...split }).map(row => row.label)).toEqual(['Método de pago', 'Efectivo', 'Nequi', 'Efectivo recibido', 'Vuelto'])
  })

  it('no inventa un reparto: un solo medio, partes que no suman o un pago devuelto no cuentan', () => {
    expect(splitEvidence([cash], 30000)).toBeNull()
    expect(splitEvidence([cash, nequi], 85001)).toBeNull()
    expect(splitEvidence([cash, { ...nequi, direction: 'REFUND' }], 85000)).toBeNull()
  })
})
