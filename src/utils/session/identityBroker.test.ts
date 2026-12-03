jest.mock('../../../apollo/helpers/session-token', () => ({ getAccessToken: () => 'access-token' }))
jest.mock('../../../apollo/getDeviceId', () => ({ getDeviceId: async () => 'device-1' }))
jest.mock('../network/backendUrl', () => ({ backendBaseUrl: () => 'http://192.168.1.10:4000' }))

import {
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

  it('uses the broker for Google account linking too', async () => {
    const resultPromise = requestAccountLinkIdentity()
    await flushPromises()

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ purpose: 'ACCOUNT_LINK', deviceId: 'device-1' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('targetUserId')
    emitBrokerResult(popup, 'tx-1')

    await expect(resultPromise).resolves.toEqual({ transactionId: 'tx-1', assertion: 'signed-assertion' })
  })
})
