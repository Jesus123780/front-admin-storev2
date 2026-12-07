import { getSummary } from './order-financials'

type SaleFinancials = NonNullable<Parameters<typeof getSummary>[0]>

jest.mock('pkg-components', () => ({
  getNumberCurrency: () => 'COP',
  formatExactMoney: (cents: bigint) => `$${(Number(cents) / 100).toFixed(2)}`
}))

const row = (key: string, name: string, value: number, effect = 'INFO') =>
  ({ key, name, value, numericValue: value, exactValue: String(value), effect, unit: 'MONEY' })

describe('getSummary — impuestos', () => {
  it('no duplica la fila de impuestos incluidos que ya trae el summary del back', () => {
    const financials = {
      source: 'persisted',
      valid: true,
      breakdownVerified: true,
      payableTotal: 899,
      summary: [
        row('gross', 'Subtotal cobrable', 899, 'TOTAL'),
        row('taxIncluded', 'Impuestos incluidos en el precio', 66.59),
        row('netTotal', 'Neto de mercancía', 899, 'TOTAL')
      ],
      tax: { includedTotal: 66.59, addedTotal: 0 }
    } as unknown as SaleFinancials
    const { rows } = getSummary(financials, [])
    const taxRows = rows.filter((r: { label: string }) => /impuesto/i.test(r.label))
    expect(taxRows).toHaveLength(1)
    expect(taxRows[0]).toMatchObject({ key: 'taxIncluded', label: 'Impuestos incluidos en los precios', effect: 'INFO' })
    expect(taxRows[0].text).toBe('$66.59')
    expect(rows.map((r: { key: string }) => r.key)).toEqual(['gross', 'taxIncluded', 'netTotal'])
  })

  it('impuesto excluido: una sola fila que suma', () => {
    const financials = {
      source: 'persisted',
      valid: true,
      breakdownVerified: true,
      payableTotal: 1190,
      summary: [row('gross', 'Subtotal cobrable', 1000, 'TOTAL'), row('totalVat', 'Impuestos', 190, 'ADD'), row('netTotal', 'Neto', 1190, 'TOTAL')],
      tax: { includedTotal: 0, addedTotal: 190 }
    } as unknown as SaleFinancials
    const taxRows = getSummary(financials, []).rows.filter((r: { label: string }) => /impuesto/i.test(r.label))
    expect(taxRows).toHaveLength(1)
    expect(taxRows[0]).toMatchObject({ key: 'taxAdded', effect: 'ADD' })
  })
})

describe('getSummary — domicilio (mercancía $100.000, domicilio $5.000)', () => {
  const sale = (payable: number, extra: ReturnType<typeof row>[]) => ({
    source: 'persisted', valid: true, breakdownVerified: true, payableTotal: payable,
    summary: [row('gross', 'Subtotal cobrable', 100000, 'TOTAL'), ...extra],
    tax: null
  }) as unknown as SaleFinancials

  it('pago directo al proveedor: recaudo $100.000, domicilio externo aparte y costo total $105.000', () => {
    const r = getSummary(sale(100000, [
      row('externalDeliveryPayment', 'Domicilio externo', 5000),
      row('customerTotal', 'Costo total para el cliente', 105000)
    ]), [])
    expect(r.final).toMatch(/100000\.00/)
    expect(r.external?.amount).toMatch(/5000\.00/)
    expect(r.external?.customerTotal).toMatch(/105000\.00/)
    expect(r.rows.map((x: { key: string }) => x.key)).not.toContain('externalDeliveryPayment')
    expect(r.rows.map((x: { key: string }) => x.key)).not.toContain('customerTotal')
  })

  it('domicilio propio: entra en el recaudo y no hay bloque externo', () => {
    const r = getSummary(sale(105000, [row('delivery', 'Domicilio cobrado en POS', 5000, 'ADD')]), [])
    expect(r.external).toBeNull()
    expect(r.final).toMatch(/105000\.00/)
    expect(r.rows.map((x: { key: string }) => x.key)).toContain('delivery')
  })

  it('recaudado para un tercero: entra en el recaudo y no hay bloque externo', () => {
    const r = getSummary(sale(105000, [
      row('delivery', 'Domicilio cobrado en POS', 5000, 'ADD'),
      row('thirdPartyPayable', 'Importe de terceros (incluido en cobro)', 5000)
    ]), [])
    expect(r.external).toBeNull()
    expect(r.final).toMatch(/105000\.00/)
  })

  it('sin verificar: no muestra el bloque externo', () => {
    const unverified = { ...sale(100000, [row('externalDeliveryPayment', 'Domicilio externo', 5000)]), breakdownVerified: false } as unknown as SaleFinancials
    expect(getSummary(unverified, []).external).toBeNull()
  })
})

describe('getSummary — glosario financiero', () => {
  const base = (extra: ReturnType<typeof row>[], payable = 45000) => ({
    source: 'persisted', valid: true, breakdownVerified: true, payableTotal: payable,
    summary: [row('gross', 'Subtotal cobrable', 40000, 'TOTAL'), ...extra], tax: { includedTotal: 2962.96, addedTotal: 0 }
  }) as unknown as SaleFinancials

  it('el total final se llama "Total cobrado al cliente" y explica que no es ingreso propio', () => {
    const r = getSummary(base([]), [])
    expect(r.finalLabel).toBe('Total cobrado al cliente')
    expect(r.finalHint).toMatch(/no es el ingreso propio/i)
  })

  it('domicilio recaudado para un tercero: una sola línea, de quién es, sin repetir el importe', () => {
    const r = getSummary(base([row('delivery', 'Domicilio cobrado en POS', 5000, 'ADD'), row('thirdPartyPayable', 'Importe de terceros (incluido en cobro)', 5000)]), [])
    expect(r.rows.map((x: { key: string }) => x.key)).not.toContain('thirdPartyPayable')
    const delivery = r.rows.find((x: { key: string }) => x.key === 'delivery')
    expect(delivery?.label).toBe('Domicilio cobrado para el proveedor')
    expect(delivery?.hint).toMatch(/pertenece al proveedor/i)
  })

  it('domicilio propio: se rotula como ingreso del comercio', () => {
    const r = getSummary(base([row('delivery', 'Domicilio cobrado en POS', 5000, 'ADD')]), [])
    expect(r.rows.find((x: { key: string }) => x.key === 'delivery')?.label).toBe('Domicilio cobrado (ingreso del comercio)')
  })

  it('impuestos incluidos y propina indican a quién pertenecen', () => {
    const r = getSummary(base([row('tip', 'Propina', 2000, 'ADD')]), [])
    expect(r.rows.find((x: { key: string }) => x.key === 'taxIncluded')?.hint).toMatch(/Estado/)
    expect(r.rows.find((x: { key: string }) => x.key === 'tip')?.hint).toMatch(/trabajadores/)
  })
})

