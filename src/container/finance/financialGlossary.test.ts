import { saleRows } from './cancellations/CancellationSummary'
import { historyRows } from './refunds/RefundSummary'

jest.mock('pkg-components', () => ({ AmountHighlight: () => null, FinancialLedger: () => null }))
jest.mock('./refunds/RefundCashPicker', () => ({ cashName: () => 'Caja' }))
jest.mock('./refunds/RefundRoundingHelp', () => ({ RefundRoundingHelp: () => null }))

const byKey = (rows: Array<{ key: string, label: string, hint?: string }>, key: string) => rows.find(r => r.key === key)

describe('devoluciones: vocabulario financiero compartido', () => {
  const rows = historyRows({
    preview: { merchandiseNetMinor: '10000000' } as never,
    accounting: { confirmedRefundMinor: '10000000', pendingRefundMinor: '0' } as never,
    summary: { remainingRefundableMinor: '0', originalRefundableMinor: '10000000' } as never
  })

  it('«Total de la venta» ya no rotula la mercancía: dice qué incluye y qué no', () => {
    const row = byKey(rows, 'original')
    expect(row?.label).toBe('Mercancía de la venta')
    expect(row?.hint).toMatch(/No incluye propina ni domicilio/)
  })

  it('cada fila del historial explica su significado', () => {
    for (const key of ['confirmed', 'pending', 'refundable']) {expect(byKey(rows, key)?.hint).toBeTruthy()}
  })
})

describe('cancelaciones: vocabulario financiero compartido', () => {
  const view = {
    charges: {
      merchandiseMinor: '4000000', tipMinor: '200000', deliveryMinor: '500000', unexplainedMinor: '0',
      appliedMinor: '4700000', roundingMinor: '0', settledMinor: '4700000', paymentKind: 'CASH', confirmedCollections: 1
    },
    confirmedRefundMinor: '0', pendingRefundMinor: '0', effectiveMerchandiseMinor: '4000000', verified: true
  } as never
  const rows = saleRows(view)

  it('propina y domicilio dicen a quién pertenecen y que se conservan', () => {
    expect(byKey(rows, 'tip')?.hint).toMatch(/trabajadores/)
    expect(byKey(rows, 'delivery')?.hint).toMatch(/revisión manual/)
  })

  it('el total cobrado se llama «Total cobrado al cliente» y aclara que no es ingreso propio', () => {
    const row = byKey(rows, 'applied')
    expect(row?.label).toBe('Total cobrado al cliente')
    expect(row?.hint).toMatch(/No es el ingreso propio/)
  })
})

describe('desglose de impuestos en devoluciones y cancelaciones', () => {
  const ivaPortion = { taxCode: 'IVA_19', rate: '19', baseMinor: '840335', taxMinor: '159664' }

  it('devoluciones: muestra base e impuesto por tarifa de lo ya devuelto y de lo que queda', () => {
    const rows = historyRows({
      preview: { merchandiseNetMinor: '999999', remainingTaxes: [ivaPortion] } as never,
      accounting: { confirmedRefundMinor: '0', pendingRefundMinor: '0', confirmedTaxes: [{ ...ivaPortion, baseMinor: '280112', taxMinor: '53221' }] } as never,
      summary: { remainingRefundableMinor: '666666', originalRefundableMinor: '999999' } as never
    })
    const labels = rows.map(r => r.label)
    expect(labels).toContain('Base gravable · IVA 19%')
    expect(labels).toContain('Impuesto · IVA 19%')
    const tax = rows.filter(r => r.key.startsWith('confirmed-tax'))[0]
    expect(tax.value).toBe('532.21')
    expect(tax.hint).toMatch(/Estado/)
  })

  it('venta sin snapshot fiscal: no agrega filas de impuesto', () => {
    const rows = historyRows({
      preview: { merchandiseNetMinor: '1000', remainingTaxes: [] } as never,
      accounting: { confirmedRefundMinor: '0', pendingRefundMinor: '0', confirmedTaxes: [] } as never,
      summary: null
    })
    expect(rows.some(r => r.key.includes('-tax-'))).toBe(false)
  })

  it('cancelaciones: el impuesto que se revierte y el ya devuelto salen del servidor', () => {
    const rows = saleRows({
      charges: null, originalMerchandiseMinor: '999999', originalCollectedMinor: '999999', excludedChargesMinor: '0',
      confirmedRefundMinor: '0', pendingRefundMinor: '0', effectiveMerchandiseMinor: '999999', verified: true,
      remainingTaxes: [ivaPortion], confirmedTaxes: []
    } as never)
    expect(rows.find(r => r.key === 'remaining-tax-IVA_19-19')?.value).toBe('1596.64')
  })
})

describe('cancelaciones: modalidad del domicilio', () => {
  const base = { merchandiseMinor: '4000000', tipMinor: '0', unexplainedMinor: '0', appliedMinor: '4500000', roundingMinor: '0', settledMinor: '4500000', paymentKind: 'CARD', confirmedCollections: 1 }
  const view = (charges: object) => ({ charges: { ...base, ...charges }, confirmedRefundMinor: '0', pendingRefundMinor: '0', effectiveMerchandiseMinor: '4000000', verified: true }) as never

  it('domicilio recaudado para un proveedor: se rotula como del proveedor', () => {
    const rows = saleRows(view({ deliveryMinor: '500000', deliveryMode: 'THIRD_PARTY_COLLECTED', thirdPartyDeliveryMinor: '500000', externalDeliveryMinor: '0' }))
    expect(rows.find(r => r.key === 'delivery')?.label).toBe('Domicilio del proveedor · no se devuelve')
    expect(rows.some(r => r.key === 'externalDelivery')).toBe(false)
  })

  it('domicilio propio: se rotula como propio', () => {
    const rows = saleRows(view({ deliveryMinor: '500000', deliveryMode: 'MERCHANT', thirdPartyDeliveryMinor: '0', externalDeliveryMinor: '0' }))
    expect(rows.find(r => r.key === 'delivery')?.label).toBe('Domicilio propio · no se devuelve')
  })

  it('domicilio externo: fila informativa fuera del cobro, con su explicación', () => {
    const rows = saleRows(view({ deliveryMinor: '0', deliveryMode: 'THIRD_PARTY_DIRECT', thirdPartyDeliveryMinor: '0', externalDeliveryMinor: '500000', appliedMinor: '4000000', settledMinor: '4000000' }))
    const row = rows.find(r => r.key === 'externalDelivery')
    expect(row?.value).toBe('5000.00')
    expect(row?.hint).toMatch(/nunca pasó por la caja/)
    expect(rows.some(r => r.key === 'delivery')).toBe(false)
  })

  it('venta sin snapshot de domicilio: rótulo genérico', () => {
    const rows = saleRows(view({ deliveryMinor: '500000' }))
    expect(rows.find(r => r.key === 'delivery')?.label).toBe('Domicilio · no se devuelve')
  })
})
