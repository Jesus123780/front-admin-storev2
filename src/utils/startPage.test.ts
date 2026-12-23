import { isKnownStartPage, normalizeStartPage, PRODUCTS_START_PAGE, startPageFromValue } from './startPage'

describe('startPage', () => {
  it('migra el valor antiguo /products a la ruta con página', () => {
    expect(normalizeStartPage('/products')).toBe(PRODUCTS_START_PAGE)
    expect(normalizeStartPage('/sales')).toBe('/sales')
  })

  it('valida el valor guardado contra rutas conocidas', () => {
    expect(startPageFromValue(PRODUCTS_START_PAGE)).toBe(PRODUCTS_START_PAGE)
    expect(startPageFromValue('/products')).toBe(PRODUCTS_START_PAGE)
    expect(startPageFromValue('/orders')).toBe('/orders')
  })

  it('rechaza valores externos, inventados, vacíos o que no son texto', () => {
    for (const value of ['https://evil.test', '//evil.test', '/admin', '', 7, { to: '/sales' }, undefined, null]) {
      expect(startPageFromValue(value)).toBeNull()
    }
    expect(isKnownStartPage('/clients')).toBe(false)
  })
})
