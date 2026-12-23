import type { ProductProfitability } from 'npm-pkg-hook'

import { costActions, profitInputs, recommendationActions } from './profitabilityActions'

const ctx = { productId: 'p 1', productName: 'Hamburguesa', stockManaged: true, inEditForm: false }
const withUnit = (unit: Partial<ProductProfitability['unit']>) => ({ unit: { price: 5000, base: 5000, cost: 2000, ...unit } }) as unknown as ProductProfitability

describe('profitInputs', () => {
  it('sin costo: enlaza a valoración filtrada, compra y receta', () => {
    const cost = profitInputs(withUnit({ cost: null }), ctx).find(input => input.key === 'cost')
    expect(cost?.ok).toBe(false)
    expect(cost?.actions).toEqual([
      { label: 'Valorar el inventario', href: '/purchases/valuation?search=Hamburguesa' },
      { label: 'Registrar una compra', href: '/purchases/invoices' },
      { label: 'Armar la receta', href: '/purchases/recipes' }
    ])
  })

  it('sin control de existencias no ofrece valoración', () => {
    expect(costActions({ ...ctx, stockManaged: false }).map(action => action.label)).toEqual(['Registrar una compra', 'Armar la receta'])
  })

  it('sin precio: el impuesto no se marca como faltante y el precio lleva a editar', () => {
    const [price, tax] = profitInputs(withUnit({ price: null, base: null }), ctx)
    expect(price.ok).toBe(false)
    expect(price.actions).toEqual([{ label: 'Asignar precio', href: '/products/edit?pId=p%201' }])
    expect(tax.ok).toBe(true)
  })

  it('con precio sin base: falta el impuesto; en edición apunta al formulario abierto', () => {
    const tax = profitInputs(withUnit({ base: null }), { ...ctx, inEditForm: true }).find(input => input.key === 'tax')
    expect(tax?.ok).toBe(false)
    expect(tax?.actions).toEqual([{ label: 'Revisar impuesto', form: true }])
  })

  it('completo: nada falta', () => {
    expect(profitInputs(withUnit({}), ctx).every(input => input.ok && input.actions.length === 0)).toBe(true)
  })
})

describe('recommendationActions', () => {
  it('cada recomendación lleva a su pantalla', () => {
    expect(recommendationActions('RAISE_PRICE', ctx)).toEqual([{ label: 'Cambiar el precio', href: '/products/edit?pId=p%201' }])
    expect(recommendationActions('INVOICE_RECEIPT', ctx)).toEqual([{ label: 'Ver recepciones', href: '/purchases/receipts' }])
    expect(recommendationActions('NEGOTIATE_COST', ctx)).toEqual([{ label: 'Ver proveedores', href: '/suppliers' }])
    expect(recommendationActions('REVIEW_DISCOUNTS', ctx)).toEqual([])
  })
})
