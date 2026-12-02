import { checkoutTaxLine } from './taxDisplay'

describe('checkoutTaxLine', () => {
  it('impuesto incluido de una sola tarifa: "INC 8%" informativo', () => {
    expect(checkoutTaxLine({ taxIncluded: 66.59, taxAdded: 0, taxSummary: [{ taxCode: 'INC_8', taxKind: 'PERCENT', rate: 8, base: 832.41, tax: 66.59 }] }))
      .toEqual({ label: 'INC 8%', amount: 66.59, included: true })
  })

  it('excluidos con varias tarifas: suma "impuestos"', () => {
    expect(checkoutTaxLine({
      taxIncluded: 0,
      taxAdded: 270,
      taxSummary: [{ taxCode: 'IVA_19', taxKind: 'PERCENT', rate: 19, base: 1000, tax: 190 }, { taxCode: 'INC_8', taxKind: 'PERCENT', rate: 8, base: 1000, tax: 80 }]
    })).toEqual({ label: 'impuestos', amount: 270, included: false })
  })

  it('D-14: bolsa regalada → INC a cargo del comercio aparte; el cliente no lo paga', () => {
    const bag = { taxCode: 'INC_BOLSA', taxKind: 'PER_UNIT', rate: 0, base: 0, tax: 146 }
    expect(checkoutTaxLine({ taxIncluded: 0, taxAdded: 0, taxBorneByMerchant: 146, taxSummary: [bag] }))
      .toMatchObject({ amount: 0, included: true, borne: 146 })
    const iva = { taxCode: 'IVA_19', taxKind: 'PERCENT', rate: 19, base: 840.34, tax: 159.66 }
    expect(checkoutTaxLine({ taxIncluded: 159.66, taxAdded: 0, taxBorneByMerchant: 73, taxSummary: [{ ...bag, tax: 73 }, iva] }))
      .toMatchObject({ amount: 159.66, included: true, borne: 73 })
    expect(checkoutTaxLine({ taxIncluded: 159.66, taxAdded: 0, taxSummary: [iva] })).not.toHaveProperty('borne')
  })

  it('sin impuestos o sin totales: null', () => {
    expect(checkoutTaxLine(null)).toBeNull()
    expect(checkoutTaxLine({ taxIncluded: 0, taxAdded: 0, taxSummary: [] })).toBeNull()
  })
})
