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
    // Con varias tarifas el total sigue siendo la suma y además viaja el desglose por tarifa.
    })).toEqual({ label: 'impuestos', amount: 270, included: false, breakdown: [{ label: 'IVA 19%', amount: 190 }, { label: 'INC 8%', amount: 80 }] })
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

describe('resumen del cobro: desglose por tarifa y notas fiscales', () => {
  const { checkoutTaxLine: line, checkoutFiscalNotes: notes } = jest.requireActual('./taxDisplay')

  it('con una sola tarifa no hay desglose; con varias, una fila por tarifa con impuesto', () => {
    expect(line({ taxIncluded: 1900, taxAdded: 0, taxSummary: [{ code: 'IVA_19', kind: 'PERCENT', rate: 19, base: 10000, tax: 1900 }] }))
      .toEqual({ label: 'IVA 19%', amount: 1900, included: true })
    expect(line({ taxIncluded: 2700, taxAdded: 0, taxSummary: [
      { code: 'IVA_19', kind: 'PERCENT', rate: 19, base: 10000, tax: 1900 },
      { code: 'INC_8', kind: 'PERCENT', rate: 8, base: 10000, tax: 800 },
      { code: 'IVA_EXCLUIDO', kind: 'PERCENT', rate: 0, base: 5000, tax: 0 }
    ] })).toEqual({ label: 'impuestos', amount: 2700, included: true, breakdown: [{ label: 'IVA 19%', amount: 1900 }, { label: 'INC 8%', amount: 800 }] })
  })

  it('el desglose solo viaja si sus filas suman el monto de la línea (en centavos)', () => {
    const iva = { code: 'IVA_19', kind: 'PERCENT', rate: 19, base: 10000, tax: 1900 }
    const inc = { code: 'INC_8', kind: 'PERCENT', rate: 8, base: 10000, tax: 800 }
    // Un producto con impuesto incluido y otro sumado: la línea muestra solo lo sumado (800); las filas suman 2700.
    expect(line({ taxIncluded: 1900, taxAdded: 800, taxSummary: [iva, inc] })).toEqual({ label: 'impuestos', amount: 800, included: false, alsoIncluded: 1900 })
    // H11: una sola tarifa con parte incluida y parte sumada: la línea no lleva el nombre de la tarifa con un monto parcial.
    expect(line({ taxIncluded: 1900, taxAdded: 950, taxSummary: [{ ...iva, base: 15000, tax: 2850 }] })).toEqual({ label: 'impuestos', amount: 950, included: false, alsoIncluded: 1900 })
    // Solo sumado o solo incluido: sin `alsoIncluded`.
    expect(line({ taxIncluded: 0, taxAdded: 800, taxSummary: [inc] })).toEqual({ label: 'INC 8%', amount: 800, included: false })
    expect(line({ taxIncluded: 1900, taxAdded: 0, taxSummary: [iva] })).not.toHaveProperty('alsoIncluded')
    // Bolsa de cortesía: su impuesto está en `taxSummary` pero lo asume el comercio; no es desglose de lo que paga el cliente.
    const bag = { code: 'INC_BOLSA', kind: 'PER_UNIT', rate: 0, base: 0, tax: 73 }
    expect(line({ taxIncluded: 1900, taxAdded: 0, taxBorneByMerchant: 73, taxSummary: [iva, bag] })).toEqual({ label: 'impuestos', amount: 1900, included: true, borne: 73 })
    expect(line({ taxIncluded: 0, taxAdded: 0, taxBorneByMerchant: 146, taxSummary: [{ ...bag, tax: 73 }, { ...bag, code: 'INC_BOLSA_2', tax: 73 }] })).not.toHaveProperty('breakdown')
    // Decimales: 0.1 + 0.2 no es 0.3 en coma flotante, pero sí en centavos.
    expect(line({ taxIncluded: 0.3, taxAdded: 0, taxSummary: [{ ...iva, tax: 0.1 }, { ...inc, tax: 0.2 }] }))
      .toEqual({ label: 'impuestos', amount: 0.3, included: true, breakdown: [{ label: 'IVA 19%', amount: 0.1 }, { label: 'INC 8%', amount: 0.2 }] })
    // Un centavo de diferencia basta para no enviarlo.
    expect(line({ taxIncluded: 2700.01, taxAdded: 0, taxSummary: [iva, inc] })).not.toHaveProperty('breakdown')
  })

  it('notas: solo con impuestos activos y según la responsabilidad del comercio', () => {
    expect(notes(null)).toEqual([])
    expect(notes({ taxEnabled: false, vatResponsible: false })).toEqual([])
    expect(notes({ taxEnabled: true, vatResponsible: true, exemptProducer: null })).toEqual([])
    expect(notes({ taxEnabled: true, vatResponsible: false, exemptProducer: false })).toEqual([
      'Este comercio no es responsable de IVA: no se cobra IVA ni impuesto a la bolsa.',
      'Los productos exentos se venden como excluidos de IVA.'
    ])
  })
})

describe('vista de la venta: detalle fiscal', () => {
  const { saleFiscalDetail: detail, SALE_WITHOUT_TAX_SNAPSHOT_NOTE: NO_SNAPSHOT, SALE_WITHOUT_TAX_NOTE: NO_TAX } = jest.requireActual('./taxDisplay')

  const VERIFIED = { source: 'persisted', valid: true, breakdownVerified: true }

  it('H12: la cortesía es una reconstrucción; en una venta en revisión no se muestra', () => {
    const sale = (financials: Record<string, unknown>) => ({ taxEngineVersion: 1, taxIncludedTotal: 1900, taxAddedTotal: 0, financials: { ...financials, calculated: { taxBorneByMerchant: 73 } } })
    const included = { key: 'included', label: 'Impuestos incluidos en los precios', amount: 1900 }
    expect(detail(sale(VERIFIED)).rows).toEqual([included, { key: 'borne', label: 'Impuesto a cargo del comercio (cortesía)', amount: 73 }])
    expect(detail(sale({ ...VERIFIED, breakdownVerified: false })).rows).toEqual([included])
    expect(detail(sale({ ...VERIFIED, valid: false })).rows).toEqual([included])
    expect(detail(sale({})).rows).toEqual([included])
    // Solo cortesía y en revisión: sin fila, pero tampoco se afirma que no causó impuestos.
    expect(detail({ taxEngineVersion: 1, financials: { ...VERIFIED, valid: false, calculated: { taxBorneByMerchant: 73 } } })).toEqual({ rows: [], note: null })
  })

  it('H10: el impuesto del domicilio es adicional al de los productos, también cuando es el único', () => {
    expect(detail({ taxEngineVersion: 1, taxIncludedTotal: 0, taxAddedTotal: 0, taxDeliveryTotal: 798.32 }))
      .toEqual({ rows: [{ key: 'delivery', label: 'Impuesto del domicilio (adicional al de los productos)', amount: 798.32 }], note: null })
  })

  it('venta con impuesto incluido, domicilio gravado y cortesía a cargo del comercio', () => {
    const sale = {
      taxEngineVersion: 1, taxIncludedTotal: 1900, taxAddedTotal: 0, taxDeliveryTotal: 798.32,
      financials: { ...VERIFIED, calculated: { taxBorneByMerchant: 73 } }
    }
    expect(detail(sale)).toEqual({
      rows: [
        { key: 'included', label: 'Impuestos incluidos en los precios', amount: 1900 },
        { key: 'delivery', label: 'Impuesto del domicilio (adicional al de los productos)', amount: 798.32 },
        { key: 'borne', label: 'Impuesto a cargo del comercio (cortesía)', amount: 73 }
      ],
      note: null
    })
  })

  it('impuesto sumado al precio, sin `financials.tax`: la fila sale de la cabecera', () => {
    expect(detail({ taxEngineVersion: 1, taxIncludedTotal: 0, taxAddedTotal: 1900 }))
      .toEqual({ rows: [{ key: 'added', label: 'Impuestos sumados al precio', amount: 1900 }], note: null })
  })

  it('con `financials.tax` el resumen de pago ya pinta incluido y sumado: no se repiten ni se dice que no causó impuestos', () => {
    // `financials.tax` gana sobre la cabecera (1/1): con 0 incluido y 1900 sumado, ambas filas quedan para el resumen.
    expect(detail({ taxEngineVersion: 1, taxIncludedTotal: 1, taxAddedTotal: 1, financials: { tax: { includedTotal: 0, addedTotal: 1900 } } }))
      .toEqual({ rows: [], note: null })
    expect(detail({
      taxEngineVersion: 1, taxDeliveryTotal: 798.32,
      financials: { ...VERIFIED, tax: { includedTotal: 1900, addedTotal: 270 }, calculated: { taxBorneByMerchant: 73 } }
    })).toEqual({
      rows: [
        { key: 'delivery', label: 'Impuesto del domicilio (adicional al de los productos)', amount: 798.32 },
        { key: 'borne', label: 'Impuesto a cargo del comercio (cortesía)', amount: 73 }
      ],
      note: null
    })
    // Con `financials.tax` en cero, la venta sí queda como sin impuestos.
    expect(detail({ taxEngineVersion: 1, financials: { tax: { includedTotal: 0, addedTotal: 0 } } })).toEqual({ rows: [], note: NO_TAX })
  })

  it('venta sin desglose fiscal y venta sin impuestos: nota en vez de filas', () => {
    expect(detail({ pCodeRef: 'T-1' })).toEqual({ rows: [], note: NO_SNAPSHOT })
    expect(detail({ taxEngineVersion: 1, taxIncludedTotal: 0, taxAddedTotal: 0 })).toEqual({ rows: [], note: NO_TAX })
    expect(detail(null)).toEqual({ rows: [], note: null })
  })
})
