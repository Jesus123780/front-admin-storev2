import { computeLineTax } from 'exact-cart-totals'

import {
 saleTaxView, taxBreakdownText, taxNotice, taxRateLabel 
} from '../../tax/taxDisplay'
import { buildPreviewReceipt, receiptRows } from './financial-receipt'

jest.mock('pkg-components', () => ({
  numberFormat: (value: number) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}))

const quote = {
  mode: 'NONE', currency: 'COP', policyVersion: 1, customerFee: '0.00', providerCost: null,
  posCharge: '0.00', externalCharge: '0.00', merchantRevenue: '0.00', thirdPartyPayable: '0.00', merchantCost: '0.00'
} as const
const preview = (price: number, included: boolean, total: number) => buildPreviewReceipt({
  cart: [{ unitPrice: price, ProQuantity: 1, ProPrice: price, free: false, dataExtra: [], tax: { code: 'IVA_19', kind: 'PERCENT', rate: 19, included } }],
  discountType: 'PERCENT', discountPercent: 0, discountAmount: 0,
  quote, quoteReady: true, paymentMethod: 'Tarjeta', paymentKind: 'non-cash',
  cash: { kind: 'non-cash', hasItems: true, amountsValid: true, subtotal: total, delivery: 0, total, canSubmit: true }
})
const money = (v: number) => `$${v}`

describe('TAX-3.7: una sola copia de exact-cart-totals (16)', () => {
  it('computeLineTax importa en el admin', () => {
    expect(computeLineTax(11900, { code: 'IVA_19', kind: 'PERCENT', rate: 19, included: true }, 1)).toMatchObject({ base: 10000, amount: 1900 })
  })
})

describe('TAX-3.4: recibo con impuestos', () => {
  it('incluido: neto 11.900, aviso "Precios con impuestos incluidos" y desglose', () => {
    const view = preview(11900, true, 11900)
    expect([view.financials.merchandiseNet, view.financials.total]).toEqual([11900, 11900])
    const labels = receiptRows(view.financials).map(r => r.label)
    expect(labels.some(l => /^IVA 19% · Base .*10\.000,00 · Imp\. .*1\.900,00$/.test(l))).toBe(true)
    expect(labels).toContain('Precios con impuestos incluidos')
  })
  it('excluido: mercancía 10.000 + Impuestos 1.900 = total 11.900', () => {
    const view = preview(10000, false, 11900)
    expect([view.financials.merchandiseNet, view.financials.total, view.financials.taxes?.added]).toEqual([10000, 11900, 1900])
    expect(receiptRows(view.financials).find(r => r.label === '+ Impuestos')?.effect).toBe('ADD')
  })
  it('sin impuestos: filas idénticas a hoy', () => {
    const view = buildPreviewReceipt({
      cart: [{ unitPrice: 899, ProQuantity: 1, ProPrice: 899, free: false, dataExtra: [] }],
      discountType: 'PERCENT', discountPercent: 0, discountAmount: 0, quote, quoteReady: true, paymentMethod: 'Tarjeta', paymentKind: 'non-cash',
      cash: { kind: 'non-cash', hasItems: true, amountsValid: true, subtotal: 899, delivery: 0, total: 899, canSubmit: true }
    })
    expect(view.financials.taxes).toBeNull()
    expect(receiptRows(view.financials).some(r => /impuesto/i.test(r.label))).toBe(false)
  })
})

describe('taxDisplay', () => {
  it('etiquetas, texto y aviso', () => {
    expect([taxRateLabel('IVA_19', 'PERCENT', 19), taxRateLabel('INC_8', 'PERCENT', 8), taxRateLabel('INC_BOLSA', 'PER_UNIT', 0)]).toEqual(['IVA 19%', 'INC 8%', 'Imp. bolsa'])
    expect(taxBreakdownText({ code: 'IVA_19', kind: 'PERCENT', rate: 19, base: 10000, tax: 1900 }, money)).toBe('IVA 19% · Base $10000 · Imp. $1900')
    const sale = { taxEngineVersion: 1, financials: { tax: { includedTotal: 0, addedTotal: 1900 } }, taxSummary: [{ taxCode: 'IVA_19', taxKind: 'PERCENT', rate: 19, base: 10000, tax: 1900 }] }
    expect(taxNotice(saleTaxView(sale), money)).toBe('+ Impuestos $1900')
    expect(taxNotice(saleTaxView({ ...sale, financials: { tax: { includedTotal: 1900, addedTotal: 0 } } }), money)).toBe('Precios con impuestos incluidos')
    expect(saleTaxView({ financials: {} })).toBeNull()
  })
})
