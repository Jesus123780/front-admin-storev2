/**
 * @jest-environment node
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { WebSocket } from 'ws'

import {
  attachRealtimeHub,
  closeRealtimeHub,
  ensureRealtimeHub,
  REALTIME_PATH
} from './realtimeHub'

const listen = (server: Server, port = 0): Promise<number> =>
  new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve((server.address() as AddressInfo).port))
  })

const close = (server: Server): Promise<void> =>
  new Promise((resolve) => server.close(() => resolve()))

const firstMessage = (url: string): Promise<{ ws: WebSocket; message: string }> =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.once('message', (data) => resolve({ ws, message: data.toString() }))
    ws.once('error', reject)
  })

const env = { NODE_ENV: 'production' } as NodeJS.ProcessEnv

describe('realtime hub', () => {
  afterEach(async () => {
    await closeRealtimeHub()
  })

  it('starts a single hub for concurrent callers (the EADDRINUSE race)', async () => {
    const hubs = await Promise.all(Array.from({ length: 20 }, () => ensureRealtimeHub(env)))
    expect(new Set(hubs).size).toBe(1)
    expect(new Set(hubs.map((hub) => hub.endpoint.port)).size).toBe(1)
  })

  it('works while port 40000 is held by another program', async () => {
    const blocker = createServer()
    let blocked = true
    await listen(blocker, 40000).catch(() => { blocked = false })
    try {
      const hub = await ensureRealtimeHub(env)
      expect(hub.endpoint.port).not.toBe(40000)
      const { ws, message } = await firstMessage(`ws://127.0.0.1:${hub.endpoint.port}${REALTIME_PATH}`)
      expect(JSON.parse(message)).toEqual({ active: true })
      ws.terminate()
    } finally {
      if (blocked) {await close(blocker)}
    }
  })

  it('broadcasts to connected clients and rejects other upgrade paths', async () => {
    const hub = await ensureRealtimeHub(env)
    const { ws } = await firstMessage(`ws://127.0.0.1:${hub.endpoint.port}${REALTIME_PATH}`)
    const received = new Promise<string>((resolve) => ws.once('message', (data) => resolve(data.toString())))
    expect(hub.broadcast('hello')).toBe(1)
    await expect(received).resolves.toBe('hello')
    ws.terminate()

    const rejected = new WebSocket(`ws://127.0.0.1:${hub.endpoint.port}/other`)
    await expect(new Promise((_resolve, reject) => rejected.once('error', reject))).rejects.toBeDefined()
  })

  it('rejects WebSocket handshakes from other sites', async () => {
    const server = createServer()
    const port = await listen(server)
    attachRealtimeHub(server)
    const url = `ws://127.0.0.1:${port}${REALTIME_PATH}`
    const rejected = (origin: string) => {
      const socket = new WebSocket(url, { origin })
      return new Promise((resolve, reject) => {
        socket.once('open', () => { socket.terminate(); resolve('accepted') })
        socket.once('error', reject)
      })
    }
    try {
      await expect(rejected('https://evil.example')).rejects.toThrow(/403/)
      // Same origin as the page means same port too (another local app on 127.0.0.1:1).
      await expect(rejected('http://127.0.0.1:1')).rejects.toThrow(/403/)
      const { ws } = await firstMessage(url)
      ws.terminate()
      await expect(rejected(`http://127.0.0.1:${port}`)).resolves.toBe('accepted')
    } finally {
      await closeRealtimeHub()
      server.closeAllConnections()
      await close(server)
    }
  })

  it('standalone hub accepts the page host on another port, not other hosts', async () => {
    const hub = await ensureRealtimeHub(env)
    const url = `ws://127.0.0.1:${hub.endpoint.port}${REALTIME_PATH}`
    const page = new WebSocket(url, { origin: 'http://127.0.0.1:3000' })
    await new Promise((resolve, reject) => { page.once('message', resolve); page.once('error', reject) })
    page.terminate()
    const foreign = new WebSocket(url, { origin: 'http://evil.example:3000' })
    await expect(new Promise((resolve, reject) => {
      foreign.once('open', () => { foreign.terminate(); resolve('accepted') })
      foreign.once('error', reject)
    })).rejects.toThrow(/403/)
  })

  it('a closed hub is replaced on the next call (clients reconnect to the new endpoint)', async () => {
    const first = await ensureRealtimeHub(env)
    await closeRealtimeHub()
    const second = await ensureRealtimeHub(env)
    expect(second).not.toBe(first)
    const { ws, message } = await firstMessage(`ws://127.0.0.1:${second.endpoint.port}${REALTIME_PATH}`)
    expect(JSON.parse(message)).toEqual({ active: true })
    ws.terminate()
  })

  it('attached mode shares the page server (no extra port) and wins over standalone', async () => {
    const server = createServer((_req, res) => res.end('page'))
    const port = await listen(server)
    const hub = attachRealtimeHub(server)
    expect(hub.endpoint).toEqual({ port, path: REALTIME_PATH, sameOrigin: true })
    expect(await ensureRealtimeHub(env)).toBe(hub)
    const { ws, message } = await firstMessage(`ws://127.0.0.1:${port}${REALTIME_PATH}`)
    expect(JSON.parse(message)).toEqual({ active: true })
    ws.terminate()
    await closeRealtimeHub()
    server.closeAllConnections()
    await close(server)
  })
})
