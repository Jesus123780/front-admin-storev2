import { describeProductPricing } from './productPricing'

const inc8 = { code: 'INC_8', label: 'INC 8%', family: 'INC', kind: 'PERCENT', rate: 8, deductible: false } as never
const iva19 = { code: 'IVA_19', label: 'IVA 19%', family: 'IVA', kind: 'PERCENT', rate: 19, deductible: true } as never
const amount = (rows: ReturnType<typeof describeProductPricing>['rows'], key: string) => rows.find(r => r.key === key)?.amount

describe('describeProductPricing', () => {
  it('perfil sin cargar: etiqueta neutra y sin desglose', () => {
    expect(describeProductPricing({ taxEnabled: null, effective: { category: null, included: true }, price: 10000 }))
      .toMatchObject({ mode: 'loading', priceLabel: 'Precio de venta', showTaxFields: false, rows: [], finalPrice: null })
  })

  it('impuestos desactivados: precio final, sin filas ni campos fiscales', () => {
    const r = describeProductPricing({ taxEnabled: false, effective: { category: iva19, included: true }, price: 10000 })
    expect(r).toMatchObject({ mode: 'disabled', priceLabel: 'Precio de venta (precio final)', showTaxFields: false, rows: [] })
    expect(r.priceHint).toMatch(/no cobra impuestos/)
  })

  it('precio con impuesto incluido: INC 8% sobre $10.800 → base 10.000, impuesto 800', () => {
    const r = describeProductPricing({ taxEnabled: true, effective: { category: inc8, included: true }, price: 10800 })
    expect(r).toMatchObject({ mode: 'included', priceLabel: 'Precio final al consumidor (impuestos incluidos)', showTaxFields: true })
    expect([amount(r.rows, 'base'), amount(r.rows, 'tax'), amount(r.rows, 'total')]).toEqual([10000, 800, 10800])
  })

  it('precio base antes de impuestos: IVA 19% sobre $10.000 → impuesto 1.900, final 11.900', () => {
    const r = describeProductPricing({ taxEnabled: true, effective: { category: iva19, included: false }, price: 10000 })
    expect(r).toMatchObject({ mode: 'excluded', priceLabel: 'Precio base antes de impuestos' })
    expect([amount(r.rows, 'base'), amount(r.rows, 'tax'), amount(r.rows, 'total')]).toEqual([10000, 1900, 11900])
  })

  it('precio cero: todo en cero y sin error', () => {
    const r = describeProductPricing({ taxEnabled: true, effective: { category: iva19, included: true }, price: 0 })
    expect([amount(r.rows, 'base'), amount(r.rows, 'tax'), amount(r.rows, 'total')]).toEqual([0, 0, 0])
  })

  it('sin categoría efectiva: el precio es la base y no hay impuesto', () => {
    const r = describeProductPricing({ taxEnabled: true, effective: { category: null, included: true }, price: 5000 })
    expect([amount(r.rows, 'base'), amount(r.rows, 'tax'), amount(r.rows, 'total')]).toEqual([5000, 0, 5000])
  })

  it('precio fuera de rango no rompe el formulario', () => {
    expect(() => describeProductPricing({ taxEnabled: true, effective: { category: iva19, included: true }, price: '9999999999999999' })).not.toThrow()
  })

  it('precio final: incluido = lo escrito; se suma = base + impuesto; desactivado = lo escrito', () => {
    expect(describeProductPricing({ taxEnabled: true, effective: { category: iva19, included: true }, price: 11900 }).finalPrice).toBe(11900)
    expect(describeProductPricing({ taxEnabled: true, effective: { category: iva19, included: false }, price: 10000 }).finalPrice).toBe(11900)
    expect(describeProductPricing({ taxEnabled: false, effective: { category: iva19, included: false }, price: 10000 }).finalPrice).toBe(10000)
  })
})
