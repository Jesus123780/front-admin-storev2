import { waitForBroker } from './brokerPopup'

const origin = 'https://example.org'
const popup = { location: { replace: jest.fn() } } as unknown as Window

function respond(status: string, transactionId = 'current', source = popup, sender = origin) {
  window.dispatchEvent(new MessageEvent('message', {
    origin: sender,
    source,
    data: { type: 'auth-broker-result', status, transactionId, assertion: 'example' }
  }))
}

describe('ventana de acceso', () => {
  it('ignora respuestas ajenas y acepta solo la transacción abierta', async () => {
    const result = waitForBroker(popup, origin, 'current', new AbortController().signal)
    respond('cancel', 'old')
    respond('cancel', 'current', window)
    respond('cancel', 'current', popup, 'https://other.example.org')
    respond('success')
    await expect(result).resolves.toEqual({ transactionId: 'current', assertion: 'example' })
  })

  it('informa cuando el proveedor no concede acceso', async () => {
    const result = waitForBroker(popup, origin, 'current', new AbortController().signal)
    respond('cancel')
    await expect(result).rejects.toThrow('Google no confirmó')
  })

  it('vence aunque la ventana no se cierre', async () => {
    jest.useFakeTimers()
    try {
      const result = waitForBroker(popup, origin, 'current', new AbortController().signal)
      jest.advanceTimersByTime(540_000)
      await expect(result).rejects.toThrow('Authentication timed out')
      expect(jest.getTimerCount()).toBe(0)
    } finally {
      jest.useRealTimers()
    }
  })
})
