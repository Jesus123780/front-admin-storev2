import { isLoopbackHost, resolveShareOrigin } from './shareOrigin'

describe('isLoopbackHost', () => {
  it('reconoce localhost y las direcciones de bucle local', () => {
    for (const host of ['localhost', 'LOCALHOST', '127.0.0.1', '127.1.2.3', '::1', '[::1]']) {
      expect(isLoopbackHost(host)).toBe(true)
    }
  })

  it('no confunde direcciones de red ni dominios', () => {
    for (const host of ['192.168.1.20', '10.0.0.5', 'tienda.local', 'localhost.example.com', '']) {
      expect(isLoopbackHost(host)).toBe(false)
    }
  })
})

describe('resolveShareOrigin', () => {
  it('abierta por la red: usa el origen actual', () => {
    expect(resolveShareOrigin({ origin: 'http://192.168.1.20:3000', hostname: '192.168.1.20', lanOrigin: 'http://10.0.0.9:3000' }))
      .toEqual({ origin: 'http://192.168.1.20:3000', reachable: true })
  })

  it('abierta en localhost: cambia a la dirección de red', () => {
    expect(resolveShareOrigin({ origin: 'http://localhost:3000', hostname: 'localhost', lanOrigin: 'http://192.168.1.20:3000/' }))
      .toEqual({ origin: 'http://192.168.1.20:3000', reachable: true })
  })

  it('en localhost sin dirección de red (o inválida): conserva localhost y lo marca como no alcanzable', () => {
    const expected = { origin: 'http://localhost:3000', reachable: false }
    expect(resolveShareOrigin({ origin: 'http://localhost:3000', hostname: 'localhost' })).toEqual(expected)
    expect(resolveShareOrigin({ origin: 'http://localhost:3000', hostname: 'localhost', lanOrigin: null })).toEqual(expected)
    expect(resolveShareOrigin({ origin: 'http://localhost:3000', hostname: 'localhost', lanOrigin: 'javascript:alert(1)' })).toEqual(expected)
    expect(resolveShareOrigin({ origin: 'http://localhost:3000', hostname: 'localhost', lanOrigin: 'no-es-url' })).toEqual(expected)
  })
})
