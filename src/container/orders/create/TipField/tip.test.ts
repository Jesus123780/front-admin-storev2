import { buildPreviewReceipt, receiptRows } from '../receipt/financial-receipt'
import { suggestedTipAmount, suggestedTipPercent } from './tip'

jest.mock('pkg-components', () => ({
  numberFormat: (value: number) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}))

const quote = {
  mode: 'NONE', currency: 'COP', policyVersion: 1, customerFee: '0.00', providerCost: null,
  posCharge: '0.00', externalCharge: '0.00', merchantRevenue: '0.00', thirdPartyPayable: '0.00', merchantCost: '0.00'
} as const
const preview = (tip: number, total: number) => buildPreviewReceipt({
  cart: [{ unitPrice: 108000, ProQuantity: 1, ProPrice: 108000, free: false, dataExtra: [], tax: { code: 'INC_8', kind: 'PERCENT', rate: 8, included: true } }],
  discountType: 'PERCENT', discountPercent: 0, discountAmount: 0,
  quote, quoteReady: true, paymentMethod: 'Tarjeta', paymentKind: 'non-cash',
  cash: { kind: 'non-cash', hasItems: true, amountsValid: true, subtotal: 108000, delivery: 0, tip, total, canSubmit: true }
})

describe('TIP-1 propina voluntaria', () => {
  it('sugerida: la de la configuración, tope 10 % (Ley 1935); 0 si no hay', () => {
    expect(suggestedTipPercent(8)).toBe(8)
    expect(suggestedTipPercent(30)).toBe(10)
    expect(suggestedTipPercent(undefined)).toBe(0)
    expect(suggestedTipAmount(108000, 10)).toBe(10800)
    expect(suggestedTipAmount('1234.55', 10)).toBe(123.46)
    expect(suggestedTipAmount(108000, 0)).toBe(0)
  })
  it('caso 9: recibo 108.000 + propina 10.000 = 118.000; la base y el INC no cambian', () => {
    const view = preview(10000, 118000)
    expect([view.financials.merchandiseNet, view.financials.tip, view.financials.total]).toEqual([108000, 10000, 118000])
    expect(view.financials.taxes?.summary).toEqual(expect.arrayContaining([expect.objectContaining({ base: 100000, tax: 8000 })]))
    expect(receiptRows(view.financials).find(r => r.label === 'Propina')).toMatchObject({ effect: 'ADD' })
  })
  it('un checkout que no suma la propina no es verificable', () => {
    expect(() => preview(10000, 108000)).toThrow()
  })
  it('sin propina no hay fila de propina', () => {
    expect(receiptRows(preview(0, 108000).financials).some(r => r.label === 'Propina')).toBe(false)
  })
})
