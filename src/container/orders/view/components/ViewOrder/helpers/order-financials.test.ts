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
