/**
 * @jest-environment node
 */
import { closeRealtimeHub } from '@/server/realtime/realtimeHub'

import { POST } from './route'

const post = (headers: Record<string, string>, body = JSON.stringify({ message: 'hi' })) =>
  POST(new Request('http://127.0.0.1:4100/api/google_auth/wss/send-ws', { method: 'POST', headers, body }))

const sameOrigin = { host: '127.0.0.1:4100', origin: 'http://127.0.0.1:4100', 'content-type': 'application/json' }

describe('POST /api/google_auth/wss/send-ws', () => {
  beforeAll(() => { jest.spyOn(console, 'info').mockImplementation(() => undefined) })
  afterAll(async () => { await closeRealtimeHub() })

  it('broadcasts same-origin JSON requests', async () => {
    expect((await post(sameOrigin)).status).toBe(200)
  })

  it('rejects cross-site requests (no-cors text/plain, other origin, missing Origin)', async () => {
    expect((await post({ ...sameOrigin, 'content-type': 'text/plain' })).status).toBe(403)
    expect((await post({ ...sameOrigin, origin: 'https://evil.example' })).status).toBe(403)
    expect((await post({ host: sameOrigin.host, 'content-type': 'application/json' })).status).toBe(403)
    expect((await post({ ...sameOrigin, 'sec-fetch-site': 'cross-site' })).status).toBe(403)
  })
})
