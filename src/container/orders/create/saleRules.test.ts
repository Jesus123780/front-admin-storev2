import { canApproveDiscount, validateSaleRules } from './saleRules'

const base = {
  gross: 100000,
  discount: 0,
  clientId: null,
  canApproveDiscount: false,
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

  it('lets the owner or orders.approve exceed the cap', () => {
    expect(validateSaleRules({ ...base, discount: 50000, canApproveDiscount: true })).toBeNull()
  })

  it('D-12: courtesies need orders.approve; the configured cap changes the result', () => {
    expect(validateSaleRules({ ...base, hasCourtesy: true })?.title).toBe('Cortesía no permitida')
    expect(validateSaleRules({ ...base, hasCourtesy: true, canApproveDiscount: true })).toBeNull()
    expect(validateSaleRules({ ...base, maxDiscountPercent: 10, discount: 5000 })).toBeNull()
    expect(validateSaleRules({ ...base, maxDiscountPercent: 10, discount: 15000 })?.title).toBe('Descuento no permitido')
  })

  it('D-12: canApproveDiscount = owner or orders.approve', () => {
    const can = (granted: string[]) => (view: string, action?: string) => view === 'orders' && granted.includes(String(action))
    expect(canApproveDiscount({ isOwner: true, can: can([]) })).toBe(true)
    expect(canApproveDiscount({ isOwner: false, can: can(['approve']) })).toBe(true)
    expect(canApproveDiscount({ isOwner: false, can: can(['create']) })).toBe(false)
  })

  it('treats a 100% cap as unlimited', () => {
    expect(validateSaleRules({ ...base, discount: 90000, maxDiscountPercent: 100 })).toBeNull()
  })
})
