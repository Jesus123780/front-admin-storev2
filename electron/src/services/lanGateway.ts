import {
  createServer, type IncomingMessage, request, type Server, type ServerResponse
} from 'node:http'
import type { Socket } from 'node:net'
import type { Duplex } from 'node:stream'

import { runtimeConfigScript } from '../../../src/server/runtime/runtimeConfig'
import { listenWithFallback } from '../runtime/portAllocator'

const BACKEND_ROUTES = /^\/(?:graphql\/?$|api\/auth(?:\/|$)|subscription2$|subscription(?:\/|$))/i
const NEXT_AUTH_ROUTES = new Set(['/api/auth/csrf', '/api/auth/signout'])
const LOOPBACK = '127.0.0.1'

interface GatewayOptions {
  address: string
  preferred?: number
  frontendPort: number
  backendPort: () => number | undefined
  proxyKey: string
}

function requestPath(req: IncomingMessage): string {
  return (req.url ?? '').split('?')[0]
}

export function isBackendRoute(path: string): boolean {
  return BACKEND_ROUTES.test(path) && !NEXT_AUTH_ROUTES.has(path)
}

export async function startLanGateway(options: GatewayOptions): Promise<{
  port: number
  url: string
  close: () => Promise<void>
}> {
  const allowed = (req: IncomingMessage): boolean => {
    const publicNavigation = req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' &&
      req.headers['sec-fetch-dest'] === 'document' && (
        /^\/(?:access|invitation|reset-password)\//.test(requestPath(req)) ||
        /^\/login(?:\/(?:password|qr))?\/?$/i.test(requestPath(req))
      )
    return req.headers.host === `${options.address}:${port}` &&
      (req.headers.origin === undefined || req.headers.origin === `http://${req.headers.host}`) &&
      (req.headers['sec-fetch-site'] !== 'cross-site' || publicNavigation)
  }

  const upstream = (req: IncomingMessage, backend: boolean) => {
    const target = backend ? options.backendPort() : options.frontendPort
    if (!target) {return null}
    const headers = { ...req.headers }
    for (const name of Object.keys(headers)) {
      if (name === 'forwarded' || name.startsWith('x-forwarded-') || name.startsWith('x-pos-')) {delete headers[name]}
    }
    if (backend) {
      headers.host = `${LOOPBACK}:${target}`
      if (headers.origin) {headers.origin = `http://localhost:${options.frontendPort}`}
      headers['x-pos-lan-key'] = options.proxyKey
      headers['x-pos-lan-ip'] = req.socket.remoteAddress
      headers['x-pos-lan-origin'] = `http://${req.headers.host}`
    }
    return request({ hostname: LOOPBACK, port: target, path: req.url, method: req.method, headers, agent: false })
  }

  const isValidPath = (req: IncomingMessage): boolean =>
    Boolean(req.url?.startsWith('/') && !req.url.startsWith('//') && !/(?:\\|%2f|%5c|%2e|%25|(?:^|\/)\.{1,2}(?:\/|$))/i.test(requestPath(req)))
  const send = (req: IncomingMessage, res: ServerResponse): void => {
    if (!allowed(req) || !isValidPath(req)) {res.writeHead(403).end(); return}
    const path = requestPath(req).toLowerCase().replace(/\/$/, '')
    if (path.includes('//')) {res.writeHead(400).end(); return}
    if (path === '/api/runtime/config.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store',
        'cross-origin-resource-policy': 'same-origin',
        'x-content-type-options': 'nosniff'
      }).end(runtimeConfigScript({
        backendUrl: `http://${req.headers.host}`,
        lanEnabled: true,
        lanClient: true
      }))
      return
    }
    if (/^\/api\/(?:desktop-whatsapp|runtime)(?:\/|$)/.test(path) || /^\/api\/auth\/dev(?:\/|$)/.test(path)) {
      res.writeHead(404).end()
      return
    }
    const out = upstream(req, isBackendRoute(path))
    if (!out) {res.writeHead(503, { 'retry-after': '1' }).end(); return}
    out.on('response', response => {
      const headers = { ...response.headers }
      const location = headers.location
      const localOrigins = ['localhost', LOOPBACK, '[::1]'].map(host => `http://${host}:${options.frontendPort}`)
      const redirectOrigin = location && localOrigins.find(origin => location === origin || location.startsWith(origin + '/'))
      if (location && redirectOrigin && !isBackendRoute(path)) {
        headers.location = `http://${req.headers.host}${location.slice(redirectOrigin.length)}`
      }
      res.writeHead(response.statusCode ?? 502, headers)
      response.on('error', () => res.destroy())
      response.pipe(res)
    })
    out.on('error', () => {
      if (!res.headersSent) {res.writeHead(502).end()}
      else {res.destroy()}
    })
    res.on('close', () => out.destroy())
    req.on('error', () => out.destroy())
    req.pipe(out)
  }

  const server: Server = createServer(send)
  const sockets = new Set<Socket>()
  server.on('connection', socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  server.on('upgrade', (req, socket: Duplex, head) => {
    const path = requestPath(req)
    if (!allowed(req) || !isValidPath(req) || !['/graphql', '/api/ws/socket'].includes(path)) {socket.destroy(); return}
    // The existing Next realtime hub expects its own origin on the upstream hop.
    req.headers.origin = `http://localhost:${options.frontendPort}`
    req.headers.host = `localhost:${options.frontendPort}`
    const out = upstream(req, path === '/graphql')
    if (!out) {socket.destroy(); return}
    out.on('response', response => {response.resume(); socket.destroy()})
    out.on('error', () => socket.destroy())
    socket.on('error', () => out.destroy())
    socket.on('close', () => out.destroy())
    out.on('upgrade', (response, remote, pending) => {
      if (socket.destroyed) {remote.destroy(); return}
      socket.on('close', () => remote.destroy())
      const headers = response.rawHeaders
      let handshake = 'HTTP/1.1 101 Switching Protocols\r\n'
      for (let i = 0; i < headers.length; i += 2) {handshake += `${headers[i]}: ${headers[i + 1]}\r\n`}
      socket.write(handshake + '\r\n')
      if (pending.length) {socket.write(pending)}
      if (head.length) {remote.write(head)}
      remote.on('error', () => socket.destroy())
      remote.on('close', () => socket.destroy())
      socket.pipe(remote).pipe(socket)
    })
    out.end()
  })

  const port = await listenWithFallback(server, { service: 'lan', host: options.address, preferred: [options.preferred] })
  return {
    port,
    url: `http://${options.address}:${port}`,
    close: () => new Promise<void>(resolve => {
      server.close(() => resolve())
      for (const socket of sockets) {socket.destroy()}
    })
  }
}
