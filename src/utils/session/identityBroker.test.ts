jest.mock('../../../apollo/helpers/session-token', () => ({ getAccessToken: () => 'access-token' }))
jest.mock('../../../apollo/getDeviceId', () => ({ getDeviceId: async () => 'device-1' }))
jest.mock('../network/backendUrl', () => ({ backendBaseUrl: () => 'http://192.168.1.10:4000' }))

import {
  requestAccountConfirmIdentity,
  requestAccountLinkIdentity,
  requestAccountSwitchIdentity
} from './identityBroker'

interface PopupStub {
  closed: boolean
  close: jest.Mock
  location: { replace: jest.Mock }
}

const createPopup = (): PopupStub => ({
  closed: false,
  close: jest.fn(),
  location: { replace: jest.fn() }
})

const flushPromises = async (): Promise<void> => {
  for (let index = 0; index < 8; index += 1) { await Promise.resolve() }
}

const emitBrokerResult = (popup: PopupStub, transactionId: string): void => {
  window.dispatchEvent(new MessageEvent('message', {
    origin: 'https://auth-broker-service.vercel.app',
    source: popup as unknown as WindowProxy,
    data: { type: 'auth-broker-result', transactionId, status: 'success', assertion: 'signed-assertion' }
  }))
}

describe('identity broker helper', () => {
  const originalFetch = global.fetch
  let popup: PopupStub
  let fetchMock: jest.Mock

  beforeEach(() => {
    process.env.NEXT_PUBLIC_AUTH_BROKER_ENABLED = 'true'
    popup = createPopup()
    Object.defineProperty(window, 'open', { configurable: true, value: jest.fn(() => popup) })
    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { transactionId: 'tx-1', authorizationUrl: 'https://auth-broker-service.vercel.app/authorize/tx-1?state=s' } })
    })
    global.fetch = fetchMock as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
    delete (window as unknown as { electron?: unknown }).electron
  })

  it('sends the linked target and accepts only the matching broker result', async () => {
    const resultPromise = requestAccountSwitchIdentity('user-target', 'store-target')
    await flushPromises()

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      purpose: 'ACCOUNT_SWITCH', targetUserId: 'user-target', idStore: 'store-target', deviceId: 'device-1'
    })
    emitBrokerResult(popup, 'tx-1')

    await expect(resultPromise).resolves.toEqual({ transactionId: 'tx-1', assertion: 'signed-assertion' })
    expect(popup.close).toHaveBeenCalledTimes(1)
  })

  it('finishes promptly when the user closes the Google popup', async () => {
    const resultPromise = requestAccountSwitchIdentity('user-target', 'store-target')
    await flushPromises()
    popup.closed = true

    await expect(resultPromise).rejects.toThrow('La confirmación fue cancelada o venció')
    expect(popup.close).toHaveBeenCalled()
  })

  it('manda qué se confirma para que el backend ligue la prueba', async () => {
    const resultPromise = requestAccountConfirmIdentity({ action: 'APPROVE_CORRECTION', resource: 'c-1:h1' }, 'store-1')
    await flushPromises()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ purpose: 'ACCOUNT_CONFIRM', action: 'APPROVE_CORRECTION', resource: 'c-1:h1', idStore: 'store-1' })
    emitBrokerResult(popup, 'tx-1')
    await expect(resultPromise).resolves.toEqual({ transactionId: 'tx-1', assertion: 'signed-assertion' })
  })

  it('cancelar corta la espera, cierra la ventana y, si aún se preparaba, no abre Google', async () => {
    const waiting = new AbortController()
    const first = requestAccountConfirmIdentity({ action: 'PASSWORD' }, undefined, waiting.signal)
    await flushPromises()
    expect(popup.location.replace).toHaveBeenCalledTimes(1)
    waiting.abort()
    await expect(first).rejects.toThrow('cancelada')
    expect(popup.close).toHaveBeenCalled()

    const early = new AbortController()
    const second = requestAccountConfirmIdentity({ action: 'PASSWORD' }, undefined, early.signal)
    early.abort()
    await expect(second).rejects.toThrow('cancelada')
    expect(popup.location.replace).toHaveBeenCalledTimes(1)
  })

  it('cancelar corta la petición aunque el servidor no responda', async () => {
    fetchMock.mockImplementation(async (_url: string, { signal }: RequestInit) => await new Promise((_resolve, reject) => { signal?.addEventListener('abort', () => { reject(new DOMException('The operation was aborted.', 'AbortError')) }) }))
    const waiting = new AbortController()
    const pending = requestAccountConfirmIdentity({ action: 'PASSWORD' }, undefined, waiting.signal)
    await flushPromises()
    waiting.abort()
    await expect(pending).rejects.toThrow('La confirmación fue cancelada')
    expect(popup.close).toHaveBeenCalled()
  })

  it('si el servidor rechaza el inicio, conserva mensaje, código y estado', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({ success: false, code: 'PASSWORD_REQUIRED', error: 'Tu cuenta ya tiene contraseña' }) })
    await expect(requestAccountConfirmIdentity({ action: 'APPROVE_CORRECTION', resource: 'c-1:h1' }, 'store-1'))
      .rejects.toMatchObject({ message: 'Tu cuenta ya tiene contraseña', code: 'PASSWORD_REQUIRED', status: 403 })
    expect(popup.close).toHaveBeenCalled()
  })

  it('uses the broker for Google account linking too', async () => {
    const resultPromise = requestAccountLinkIdentity()
    await flushPromises()

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ purpose: 'ACCOUNT_LINK', deviceId: 'device-1' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('targetUserId')
    emitBrokerResult(popup, 'tx-1')

    await expect(resultPromise).resolves.toEqual({ transactionId: 'tx-1', assertion: 'signed-assertion' })
  })
})
