import {
  DevicePairingFailure,
  normalizePairingCode,
  pairHref,
  pairingCodeFromHash,
  pairThisDevice,
  safePairReturn
} from './devicePairing'

jest.mock('../network/backendUrl', () => ({ backendBaseUrl: () => 'http://192.168.1.5:4810' }))

describe('devicePairing', () => {
  it('normalizes typed codes and rejects ambiguous characters', () => {
    expect(normalizePairingCode('s7cg-ysqy')).toBe('S7CGYSQY')
    expect(normalizePairingCode('S7CG YSQY')).toBe('S7CGYSQY')
    expect(normalizePairingCode('S7CGYSQ0')).toBeNull()
    expect(normalizePairingCode('ABC')).toBeNull()
  })

  it('reads the code from the fragment (#code or #pair)', () => {
    expect(pairingCodeFromHash('#code=S7CGYSQY')).toBe('S7CGYSQY')
    expect(pairingCodeFromHash('#pair=s7cgysqy')).toBe('S7CGYSQY')
    expect(pairingCodeFromHash('#other=1')).toBeNull()
  })

  it('only returns to internal sign-in pages (no open redirect)', () => {
    expect(safePairReturn('/login/password')).toBe('/login/password')
    expect(safePairReturn('/invitation/abc')).toBe('/invitation/abc')
    expect(safePairReturn('https://evil.test')).toBe('/login')
    expect(safePairReturn('//evil.test')).toBe('/login')
    expect(pairHref('/login/password')).toBe('/pair?next=%2Flogin%2Fpassword')
    // Sent from inside the app (store that requires pairing): comes back to that page.
    expect(safePairReturn('/dashboard')).toBe('/dashboard')
    expect(safePairReturn('/orders?tab=board')).toBe('/orders?tab=board')
    expect(safePairReturn('/pair')).toBe('/login')
    expect(safePairReturn('/pair?next=/x')).toBe('/login')
    expect(safePairReturn('/\\evil.test')).toBe('/login')
    expect(safePairReturn('/%2F%2Fevil.test')).toBe('/login')
  })

  describe('pairThisDevice', () => {
    const fetchMock = jest.fn()
    beforeEach(() => { fetchMock.mockReset(); global.fetch = fetchMock as unknown as typeof fetch })

    it('posts the code with credentials (the secret stays in the HttpOnly cookie)', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: { id: 'd1', name: 'Caja', idStore: 's1' } }) })
      await expect(pairThisDevice({ code: 'S7CGYSQY', name: 'Caja' })).resolves.toEqual({ id: 'd1', name: 'Caja', idStore: 's1' })
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toBe('http://192.168.1.5:4810/api/auth/devices/pair')
      expect(init).toMatchObject({ method: 'POST', credentials: 'include' })
      expect(JSON.parse(init.body)).toEqual({ code: 'S7CGYSQY', name: 'Caja' })
    })

    it('reports the server message, the rate limit and the network failure', async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ success: false, code: 'INVALID_CODE', error: 'Código inválido o vencido.' }) })
      await expect(pairThisDevice({ code: 'S7CGYSQY' })).rejects.toMatchObject({ message: 'Código inválido o vencido.', code: 'INVALID_CODE' })

      fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) })
      await expect(pairThisDevice({ code: 'S7CGYSQY' })).rejects.toMatchObject({ code: 'RATE_LIMITED' })

      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      await expect(pairThisDevice({ code: 'S7CGYSQY' })).rejects.toBeInstanceOf(DevicePairingFailure)
    })
  })
})
