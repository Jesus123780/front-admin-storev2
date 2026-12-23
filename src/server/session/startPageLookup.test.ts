/** @jest-environment node */
import { lookupStartPage } from './startPageLookup'

const reply = (body: unknown, ok = true) =>
  jest.fn().mockResolvedValue({ ok, json: async () => body }) as unknown as typeof fetch

const base = { token: 'tok', restaurant: 'store-1', baseUrl: 'http://back:4000' }

describe('lookupStartPage', () => {
  it('pide la preferencia del usuario al backend con su sesión y su comercio', async () => {
    const fetchImpl = reply({ data: { getConfiguration: { value: '/sales' } } })
    await expect(lookupStartPage({ ...base, fetchImpl })).resolves.toBe('/sales')
    const [url, init] = (fetchImpl as unknown as jest.Mock).mock.calls[0]
    expect(url).toBe('http://back:4000/graphql')
    expect(init.headers).toMatchObject({ authorization: 'Bearer tok', restaurant: 'store-1' })
    expect(JSON.parse(init.body).variables).toEqual({ scope: 'USER', componentName: 'UserPreferences', key: 'startPage' })
  })

  it('sin preferencia guardada, o con un valor que no es una ruta conocida: undefined', async () => {
    await expect(lookupStartPage({ ...base, fetchImpl: reply({ data: { getConfiguration: null } }) })).resolves.toBeUndefined()
    await expect(lookupStartPage({ ...base, fetchImpl: reply({ data: { getConfiguration: { value: 'https://evil.test' } } }) })).resolves.toBeUndefined()
  })

  it('migra el valor antiguo /products', async () => {
    await expect(lookupStartPage({ ...base, fetchImpl: reply({ data: { getConfiguration: { value: '/products' } } }) }))
      .resolves.toBe('/products/products?all=true')
  })

  it('no poder leer (error, HTTP, red, sin sesión) es null, nunca "sin preferencia"', async () => {
    await expect(lookupStartPage({ ...base, fetchImpl: reply({ errors: [{ message: 'SESSION_EXPIRED' }], data: null }) })).resolves.toBeNull()
    await expect(lookupStartPage({ ...base, fetchImpl: reply({}, false) })).resolves.toBeNull()
    await expect(lookupStartPage({ ...base, fetchImpl: jest.fn().mockRejectedValue(new Error('down')) as unknown as typeof fetch })).resolves.toBeNull()
    const unused = reply({})
    await expect(lookupStartPage({ ...base, token: '', fetchImpl: unused })).resolves.toBeNull()
    await expect(lookupStartPage({ ...base, baseUrl: '', fetchImpl: unused })).resolves.toBeNull()
    expect(unused).not.toHaveBeenCalled()
  })
})
