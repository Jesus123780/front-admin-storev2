import { validateSaleRules } from './saleRules'

const base = {
  gross: 100000,
  discount: 0,
  clientId: null,
  isOwner: false,
  maxDiscountPercent: 20,
  requireClientOnSale: false
}

describe('validateSaleRules', () => {
  it('passes a regular sale', () => {
    expect(validateSaleRules(base)).toBeNull()
  })

  it('requires a client when the store demands it', () => {
    expect(validateSaleRules({ ...base, requireClientOnSale: true })?.title).toBe('Cliente requerido')
    expect(validateSaleRules({ ...base, requireClientOnSale: true, clientId: 'c1' })).toBeNull()
  })

  it('blocks employees above the discount cap', () => {
    expect(validateSaleRules({ ...base, discount: 25000 })?.title).toBe('Descuento no permitido')
    expect(validateSaleRules({ ...base, discount: 20000 })).toBeNull()
  })

  it('lets the owner exceed the cap', () => {
    expect(validateSaleRules({ ...base, discount: 50000, isOwner: true })).toBeNull()
  })

  it('treats a 100% cap as unlimited', () => {
    expect(validateSaleRules({ ...base, discount: 90000, maxDiscountPercent: 100 })).toBeNull()
  })
})
