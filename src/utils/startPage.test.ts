import { isKnownStartPage, normalizeStartPage, PRODUCTS_START_PAGE, startPageFromCookie } from './startPage'

describe('startPage', () => {
  it('migra el valor antiguo /products a la ruta con página', () => {
    expect(normalizeStartPage('/products')).toBe(PRODUCTS_START_PAGE)
    expect(normalizeStartPage('/sales')).toBe('/sales')
  })

  it('decodifica la cookie y valida contra rutas conocidas', () => {
    expect(startPageFromCookie(encodeURIComponent(PRODUCTS_START_PAGE))).toBe(PRODUCTS_START_PAGE)
    expect(startPageFromCookie(encodeURIComponent('/products'))).toBe(PRODUCTS_START_PAGE)
    expect(startPageFromCookie('/orders')).toBe('/orders')
  })

  it('rechaza valores externos, inventados, vacíos o mal codificados', () => {
    for (const value of ['https://evil.test', '//evil.test', '/admin', '', '%E0%A4%A', undefined, null]) {
      expect(startPageFromCookie(value)).toBeNull()
    }
    expect(isKnownStartPage('/clients')).toBe(false)
  })
})
