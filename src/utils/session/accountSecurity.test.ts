const authRequest = jest.fn()
const requestAccountConfirmIdentity = jest.fn()

jest.mock('./accountLinks', () => ({ authRequest: (...args: unknown[]) => authRequest(...args) }))
jest.mock('./identityBroker', () => ({ requestAccountConfirmIdentity: (...args: unknown[]) => requestAccountConfirmIdentity(...args) }))

import { confirmWithGoogle } from './accountSecurity'

describe('confirmWithGoogle', () => {
  beforeEach(() => { jest.resetAllMocks(); requestAccountConfirmIdentity.mockResolvedValue({ transactionId: 'tx-1', assertion: 'firma' }) })

  it('canjea la respuesta de Google por la prueba', async () => {
    authRequest.mockResolvedValue({ proof: 'prueba' })
    await expect(confirmWithGoogle({ action: 'PASSWORD' })).resolves.toBe('prueba')
    expect(authRequest).toHaveBeenCalledWith('/identity/complete', expect.objectContaining({ body: { transactionId: 'tx-1', assertion: 'firma' } }))
  })
  it('la misma señal llega a la ventana de Google', async () => {
    authRequest.mockResolvedValue({ proof: 'prueba' }); const { signal } = new AbortController()
    await confirmWithGoogle({ action: 'PASSWORD' }, 'comercio', signal)
    expect(requestAccountConfirmIdentity.mock.calls).toEqual([[{ action: 'PASSWORD' }, 'comercio', expect.any(AbortSignal)]]); expect(requestAccountConfirmIdentity.mock.calls[0][2]).toBe(signal)
  })
  it('cancelar durante el canje no entrega la prueba, responda o no el servidor', async () => {
    for (const settle of [async () => ({ proof: 'tarde' }), async () => { throw new DOMException('aborted', 'AbortError') }]) {
      const waiting = new AbortController()
      authRequest.mockImplementationOnce(async (_path: string, { signal }: { signal?: AbortSignal }) => { expect(signal).toBe(waiting.signal); waiting.abort(); return await settle() })
      await expect(confirmWithGoogle({ action: 'PASSWORD' }, undefined, waiting.signal)).rejects.toThrow('Cancelaste')
    }
  })
  it('un rechazo del servidor llega tal cual', async () => {
    const rejection = Object.assign(new Error('Inicia sesión con Google usando dueno@test.co.'), { code: 'INVALID_CREDENTIALS', status: 401 })
    authRequest.mockRejectedValue(rejection)
    await expect(confirmWithGoogle({ action: 'PASSWORD' })).rejects.toBe(rejection)
  })
})
