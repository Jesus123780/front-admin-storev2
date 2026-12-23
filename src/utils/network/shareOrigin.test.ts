import { renderHook, waitFor } from '@testing-library/react'

import { isLoopbackHost, resolveShareOrigin, useShareOrigin } from './shareOrigin'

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

describe('useShareOrigin (localhost)', () => {
  const runtime = window as unknown as { posRuntime?: unknown }
  afterEach(() => { delete runtime.posRuntime; (global as { fetch?: unknown }).fetch = undefined })

  it('usa la dirección que publica el escritorio, con su puerto dinámico', async () => {
    runtime.posRuntime = { getEndpoints: async () => ({ lanUrl: 'http://192.168.10.11:51873/' }) }
    const { result } = renderHook(() => useShareOrigin())
    expect(result.current.status).toBe('pending')
    await waitFor(() => { expect(result.current).toEqual({ origin: 'http://192.168.10.11:51873', reachable: true, status: 'ready' }) })
  })

  it('distingue la red desactivada de una consulta fallida', async () => {
    runtime.posRuntime = { getEndpoints: async () => null }
    const off = renderHook(() => useShareOrigin())
    await waitFor(() => { expect(off.result.current.status).toBe('unavailable') })
    expect(off.result.current.reachable).toBe(false)

    delete runtime.posRuntime
    ;(global as { fetch?: unknown }).fetch = jest.fn(async () => ({ ok: false, status: 502, json: async () => ({}) }))
    const failed = renderHook(() => useShareOrigin())
    await waitFor(() => { expect(failed.result.current.status).toBe('failed') })
  })
})
