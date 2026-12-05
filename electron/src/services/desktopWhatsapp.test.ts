import { once } from 'node:events'
import {
 createServer, type IncomingMessage, type Server
} from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'

import {
 afterEach, beforeEach, jest
} from '@jest/globals'
import { WebSocket, WebSocketServer } from 'ws'

import { DesktopWhatsapp } from './desktopWhatsapp'

const EVENTS_URL = '/api/desktop-whatsapp/api/v1/sessions/events'

const upgrade = (url: string, headers: Record<string, string> = {}) => {
  const socket = { destroy: jest.fn() } as unknown as Duplex & { destroy: ReturnType<typeof jest.fn> }
  const req = {
    url,
    headers: { host: 'localhost:4000', ...headers },
    socket: { remoteAddress: '127.0.0.1', localPort: 4000 }
  } as unknown as IncomingMessage
  return { req, socket }
}

describe('DesktopWhatsapp · upgrade', () => {
  it('ignora rutas ajenas', () => {
    const service = new DesktopWhatsapp('/nonexistent', '/nonexistent-data')
    const { req, socket } = upgrade('/api/ws/socket')
    expect(service.handleUpgrade(req, socket, Buffer.alloc(0))).toBe(false)
  })

  it('servicio detenido: rechaza incluso con el token correcto', () => {
    const service = new DesktopWhatsapp('/nonexistent', '/nonexistent-data')
    const token = service.backendEnv(4000).WHATSAPP_SERVICE_TOKEN as string
    const { req, socket } = upgrade(EVENTS_URL, { 'x-api-key': token })
    expect(service.handleUpgrade(req, socket, Buffer.alloc(0))).toBe(true)
    expect(socket.destroy).toHaveBeenCalledTimes(1)
  })
})

/**
 * Service considered up: a fake WhatsApp service listens on loopback and its
 * port is assigned as the child would report it (no real process launched).
 */
describe('DesktopWhatsapp · canal de eventos con el servicio arriba', () => {
  let service: DesktopWhatsapp
  let token: string
  let upstream: WebSocketServer
  let front: Server
  let frontPort: number
  const upstreamKeys: Array<string | undefined> = []

  beforeEach(async () => {
    upstreamKeys.length = 0
    service = new DesktopWhatsapp('/nonexistent', '/nonexistent-data')
    token = service.backendEnv(4000).WHATSAPP_SERVICE_TOKEN as string
    upstream = new WebSocketServer({ host: '127.0.0.1', port: 0 })
    await once(upstream, 'listening')
    upstream.on('connection', (client, req) => {
      upstreamKeys.push(req.headers['x-api-key'] as string | undefined)
      client.send(`event:${req.url}`)
    })
    ;(service as unknown as { port?: number }).port = (upstream.address() as AddressInfo).port
    front = createServer()
    front.on('upgrade', (req, socket, head) => {
      if (!service.handleUpgrade(req, socket, head)) {socket.destroy()}
    })
    front.listen(0, '127.0.0.1')
    await once(front, 'listening')
    frontPort = (front.address() as AddressInfo).port
  })

  afterEach(async () => {
    upstream.clients.forEach(client => client.terminate())
    await new Promise(resolve => upstream.close(resolve))
    front.closeAllConnections()
    await new Promise(resolve => front.close(resolve))
  })

  /** Opens the events channel; resolves with the first forwarded message or the rejection. */
  const connect = (headers: Record<string, string>) => new Promise<{ message?: string, rejected?: boolean }>((resolve) => {
    const client = new WebSocket(`ws://127.0.0.1:${frontPort}${EVENTS_URL}`, { headers })
    client.on('message', (data) => { resolve({ message: String(data) }); client.terminate() })
    client.on('error', () => resolve({ rejected: true }))
    client.on('close', () => resolve({ rejected: true }))
  })

  it('token del backend válido: reenvía al servicio con su propia clave', async () => {
    expect(await connect({ 'x-api-key': token })).toEqual({ message: 'event:/api/v1/sessions/events' })
    expect(upstreamKeys).toEqual([token])
  })

  it('sin token (aunque sea loopback): rechaza y no abre conexión al servicio', async () => {
    expect(await connect({})).toEqual({ rejected: true })
    expect(upstreamKeys).toEqual([])
  })

  it('token inválido de igual longitud: rechaza y no abre conexión al servicio', async () => {
    const forged = token.replace(/.$/, token.endsWith('0') ? '1' : '0')
    expect(await connect({ 'x-api-key': forged })).toEqual({ rejected: true })
    expect(upstreamKeys).toEqual([])
  })
})

/** Dashboard HTTP routes: only the allowlisted actions reach the service. */
describe('DesktopWhatsapp · acciones del panel', () => {
  let service: DesktopWhatsapp
  let upstream: Server
  let front: Server
  let frontPort: number
  const seen: string[] = []

  beforeEach(async () => {
    seen.length = 0
    service = new DesktopWhatsapp('/nonexistent', '/nonexistent-data')
    upstream = createServer((req, res) => {
      seen.push(`${req.method} ${req.url} ${String(req.headers['x-api-key'] ? 'key' : 'nokey')}`)
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}')
    })
    upstream.listen(0, '127.0.0.1')
    await once(upstream, 'listening')
    ;(service as unknown as { port?: number }).port = (upstream.address() as AddressInfo).port
    front = createServer((req, res) => {
      if (!service.handleRequest(req, res)) {res.writeHead(418).end()}
    })
    front.listen(0, '127.0.0.1')
    await once(front, 'listening')
    frontPort = (front.address() as AddressInfo).port
  })

  afterEach(async () => {
    front.closeAllConnections()
    upstream.closeAllConnections()
    await new Promise(resolve => front.close(resolve))
    await new Promise(resolve => upstream.close(resolve))
  })

  const call = async (method: string, path: string) => (await fetch(`http://127.0.0.1:${frontPort}/api/desktop-whatsapp${path}`, { method })).status
  const post = async (path: string) => call('POST', path)

  it('al despertar el equipo avisa al servicio con su clave', async () => {
    service.notifyResume()
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(seen).toEqual(['POST /api/v1/system/resume key'])
  })

  it('el aviso de reanudación no se expone por el proxy del panel', async () => {
    expect(await post('/api/v1/system/resume')).toBe(404)
    expect(seen).toEqual([])
  })

  it('una ruta permitida llega al servicio con su clave', async () => {
    expect(await call('GET', '/api/status')).toBe(200)
    expect(seen).toEqual(['GET /api/status key'])
  })

  it('iniciar y cerrar sesión no se exponen: el panel usa el backend', async () => {
    expect(await post('/api/session/start')).toBe(404)
    expect(await post('/api/session/logout')).toBe(404)
    expect(seen).toEqual([])
  })

  it('una ruta fuera de la lista no llega al servicio', async () => {
    expect(await post('/api/session/delete')).toBe(404)
    expect(seen).toEqual([])
  })
})
