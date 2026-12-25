import { act, renderHook } from '@testing-library/react'

import { useDevServerStatus } from './useDevServerStatus'

class FakeSocket {
  static instances: FakeSocket[] = []
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  closed = false
  constructor(readonly url: string) { FakeSocket.instances.push(this) }
  close() {
    this.closed = true
    // Real sockets report close asynchronously, also when closed locally.
    setTimeout(() => this.onclose?.(), 0)
  }
}

const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve() }) }

describe('useDevServerStatus', () => {
  const originalWebSocket = global.WebSocket
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.useFakeTimers()
    FakeSocket.instances = []
    global.WebSocket = FakeSocket as unknown as typeof WebSocket
    global.fetch = jest.fn(async () => ({ json: async () => ({ port: 4100, path: '/api/ws/socket', sameOrigin: true }) })) as unknown as typeof fetch
  })

  afterEach(() => {
    jest.useRealTimers()
    global.WebSocket = originalWebSocket
    global.fetch = originalFetch
  })

  it('closes the previous socket and reconnects once per failure (no socket leak)', async () => {
    const { result, unmount } = renderHook(() => useDevServerStatus())
    try {
      await flush()
      expect(FakeSocket.instances).toHaveLength(1)
      const first = FakeSocket.instances[0]
      act(() => { first.onopen?.() })
      expect(result.current.connected).toBe(true)

      for (let i = 0; i < 3; i++) {
        const current = FakeSocket.instances[FakeSocket.instances.length - 1]
        act(() => { current.onmessage?.({ data: 'not json' }) })
        act(() => { current.onerror?.() })
        await act(async () => { jest.advanceTimersByTime(2000) })
        await flush()
      }

      expect(FakeSocket.instances).toHaveLength(4)
      expect(FakeSocket.instances.slice(0, 3).every((socket) => socket.closed)).toBe(true)
      expect(FakeSocket.instances[3].closed).toBe(false)
    } finally {
      unmount()
    }
    expect(FakeSocket.instances[FakeSocket.instances.length - 1].closed).toBe(true)
  })
})
