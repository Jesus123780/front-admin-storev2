import {
  createServer, type IncomingMessage, request, type Server, type ServerResponse
} from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import type { Socket } from 'node:net'
import type { Duplex } from 'node:stream'

import {
 RELEASABLE_COOKIES, releaseCookieHeaders, safeReturnUrl 
} from '../../../src/server/runtime/releaseCookies'
import { runtimeConfigScript } from '../../../src/server/runtime/runtimeConfig'
import { listenWithFallback } from '../runtime/portAllocator'

const BACKEND_ROUTES = /^\/(?:graphql\/?$|api\/auth(?:\/|$)|subscription2$|subscription(?:\/|$))/i
const NEXT_AUTH_ROUTES = new Set(['/api/auth/csrf', '/api/auth/signout'])
const LOOPBACK = '127.0.0.1'
const RUNTIME_CONFIG_PATH = '/api/runtime/config.js'
const SECURE_ORIGIN_PATH = '/api/runtime/secure-origin'
const RELEASE_COOKIES_PATH = '/api/runtime/release-cookies'
const PUBLIC_DOCUMENT = /^\/(?:access|invitation|reset-password)\//
const PUBLIC_LOGIN = /^\/login(?:\/(?:password|qr))?\/?$/i
/** Routes with server-side effects: never opened by a navigation coming from another site. */
const SERVER_ROUTE = /^\/(?:api|graphql|subscription2?)(?:\/|$)/i

type Scheme = 'http' | 'https'

interface GatewayOptions {
  address: string
  preferred?: number
  frontendPort: number
  backendPort: () => number | undefined
  proxyKey: string
  /**
   * Certificate to ALSO serve https on the same IP (another port). http stays the main
   * address: links, QR codes and invitations do not change. https exists because browsers
   * only give live camera access in a secure context.
   */
  tls?: { key: string, cert: string } | null
  securePreferred?: number
  /** Source of the session cookie names (injectable in tests). */
  env?: NodeJS.ProcessEnv
}

export interface LanGateway {
  port: number
  url: string
  /** null/absent when no certificate was given or the https listener could not bind. */
  securePort?: number | null
  secureUrl?: string | null
  close: () => Promise<void>
}

function requestPath(req: IncomingMessage): string {
  return (req.url ?? '').split('?')[0]
}

export function isBackendRoute(path: string): boolean {
  return BACKEND_ROUTES.test(path) && !NEXT_AUTH_ROUTES.has(path)
}

/** Cookies as received, not decoded (they are written back verbatim). */
function parseCookies(header: string | undefined): Record<string, string | undefined> {
  const cookies: Record<string, string | undefined> = {}
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) {continue}
    const name = part.slice(0, index).trim()
    if (!(name in cookies)) {cookies[name] = part.slice(index + 1).trim()}
  }
  return cookies
}

const NO_STORE_JSON = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff'
}

export async function startLanGateway(options: GatewayOptions): Promise<LanGateway> {
  const ports: Record<Scheme, number> = { http: 0, https: 0 }
  const originOf = (scheme: Scheme): string | null =>
    ports[scheme] ? `${scheme}://${options.address}:${ports[scheme]}` : null

  const allowed = (req: IncomingMessage, scheme: Scheme): boolean => {
    const path = requestPath(req)
    const navigation = req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' &&
      req.headers['sec-fetch-dest'] === 'document'
    // Over https the browser does send Sec-Fetch-*, and coming from the http address of this
    // same host counts as another site (the scheme differs): opening pages is allowed, server
    // routes never. The one exception hands the session cookies back to http (changes no data).
    const crossSiteDocument = navigation && (
      PUBLIC_DOCUMENT.test(path) || PUBLIC_LOGIN.test(path) ||
      (scheme === 'https' && (!SERVER_ROUTE.test(path) || path === RELEASE_COOKIES_PATH))
    )
    return req.headers.host === `${options.address}:${ports[scheme]}` &&
      (req.headers.origin === undefined || req.headers.origin === `${scheme}://${req.headers.host}`) &&
      (req.headers['sec-fetch-site'] !== 'cross-site' || crossSiteDocument)
  }

  const upstream = (req: IncomingMessage, backend: boolean, scheme: Scheme) => {
    const target = backend ? options.backendPort() : options.frontendPort
    if (!target) {return null}
    const headers = { ...req.headers }
    // x-forwarded-proto is NOT added: backend and Next must keep writing cookies without
    // `Secure`, or the http address of this same host could never read or replace them.
    for (const name of Object.keys(headers)) {
      if (name === 'forwarded' || name.startsWith('x-forwarded-') || name.startsWith('x-pos-')) {delete headers[name]}
    }
    if (backend) {
      headers.host = `${LOOPBACK}:${target}`
      if (headers.origin) {headers.origin = `http://localhost:${options.frontendPort}`}
      headers['x-pos-lan-origin'] = `${scheme}://${req.headers.host}`
    }
    // Also for Next: its server routes call the backend from this computer, and without the real
    // address the backend would take a network device for the main computer (report downloads).
    headers['x-pos-lan-key'] = options.proxyKey
    headers['x-pos-lan-ip'] = req.socket.remoteAddress
    return request({ hostname: LOOPBACK, port: target, path: req.url, method: req.method, headers, agent: false })
  }

  const isValidPath = (req: IncomingMessage): boolean =>
    Boolean(req.url?.startsWith('/') && !req.url.startsWith('//') && !/(?:\\|%2f|%5c|%2e|%25|(?:^|\/)\.{1,2}(?:\/|$))/i.test(requestPath(req)))

  /** https only: rewrites the session cookies without `Secure` and returns to the http page. */
  const releaseCookies = (req: IncomingMessage, res: ServerResponse): void => {
    const names = RELEASABLE_COOKIES(options.env ?? process.env)
    const headers: Record<string, string | string[]> = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }
    const released = releaseCookieHeaders(parseCookies(req.headers.cookie), options.address, names)
    if (released.length) {headers['set-cookie'] = released}
    let back: string | null = null
    try {
      back = safeReturnUrl(new URL(req.url ?? '', 'https://gateway.invalid').searchParams.get('back'), options.address)
      // Only back to the http listener of this gateway, never to another port of the host.
      if (back !== null && new URL(back).origin !== originOf('http')) {back = null}
    } catch {
      back = null
    }
    if (back === null) {res.writeHead(204, headers).end(); return}
    res.writeHead(302, { ...headers, location: back }).end()
  }

  const send = (scheme: Scheme) => (req: IncomingMessage, res: ServerResponse): void => {
    if (!allowed(req, scheme) || !isValidPath(req)) {res.writeHead(403).end(); return}
    const path = requestPath(req).toLowerCase().replace(/\/$/, '')
    if (path.includes('//')) {res.writeHead(400).end(); return}
    if (path === RUNTIME_CONFIG_PATH) {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store',
        'cross-origin-resource-policy': 'same-origin',
        'x-content-type-options': 'nosniff'
      }).end(runtimeConfigScript({
        backendUrl: `${scheme}://${req.headers.host}`,
        lanEnabled: true,
        lanClient: true,
        // This host is also served over http: session cookies must stay writable from both.
        ...(scheme === 'https' ? { cookieSecure: false, plainOrigin: originOf('http') ?? undefined } : {})
      }))
      return
    }
    if (path === SECURE_ORIGIN_PATH && req.method === 'GET') {
      // Offered only from the http page; the https one is already a secure context.
      res.writeHead(200, NO_STORE_JSON).end(JSON.stringify({ origin: scheme === 'http' ? originOf('https') : null }))
      return
    }
    if (path === RELEASE_COOKIES_PATH && req.method === 'GET' && scheme === 'https') {
      releaseCookies(req, res)
      return
    }
    if (/^\/api\/(?:desktop-whatsapp|runtime)(?:\/|$)/.test(path) || /^\/api\/auth\/dev(?:\/|$)/.test(path)) {
      res.writeHead(404).end()
      return
    }
    const out = upstream(req, isBackendRoute(path), scheme)
    if (!out) {res.writeHead(503, { 'retry-after': '1' }).end(); return}
    out.on('response', response => {
      const headers = { ...response.headers }
      // HSTS must never pin a host that is also served over http.
      delete headers['strict-transport-security']
      const location = headers.location
      const localOrigins = ['localhost', LOOPBACK, '[::1]'].map(host => `http://${host}:${options.frontendPort}`)
      // Next does not know this hop is https: a redirect built from the Host header would
      // point at this same port with plain http.
      if (scheme === 'https') {localOrigins.push(`http://${req.headers.host}`)}
      const redirectOrigin = location && localOrigins.find(origin => location === origin || location.startsWith(origin + '/'))
      if (location && redirectOrigin && !isBackendRoute(path)) {
        headers.location = `${scheme}://${req.headers.host}${location.slice(redirectOrigin.length)}`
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

  const upgrade = (scheme: Scheme) => (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const path = requestPath(req)
    if (!allowed(req, scheme) || !isValidPath(req) || !['/graphql', '/api/ws/socket'].includes(path)) {socket.destroy(); return}
    // The existing Next realtime hub expects its own origin on the upstream hop.
    req.headers.origin = `http://localhost:${options.frontendPort}`
    req.headers.host = `localhost:${options.frontendPort}`
    const out = upstream(req, path === '/graphql', scheme)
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
  }

  const sockets = new Set<Socket>()
  const track = (server: Server, scheme: Scheme): Server => {
    // Also fires for the raw socket under a TLS connection.
    server.on('connection', (socket: Socket) => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
    })
    server.on('upgrade', upgrade(scheme))
    return server
  }
  const closeServer = (item: Server): Promise<void> => new Promise(resolve => { item.close(() => resolve()) })

  const server = track(createServer(send('http')), 'http')
  ports.http = await listenWithFallback(server, { service: 'lan', host: options.address, preferred: [options.preferred] })

  let secure: Server | null = null
  if (options.tls) {
    try {
      const candidate = track(
        createSecureServer({ key: options.tls.key, cert: options.tls.cert }, send('https')) as unknown as Server, 'https'
      )
      // A failed handshake (the phone has not accepted the certificate yet) is not an app error.
      candidate.on('tlsClientError', () => undefined)
      ports.https = await listenWithFallback(candidate, {
        service: 'lan-https', host: options.address, preferred: [options.securePreferred]
      })
      secure = candidate
    } catch {
      // http keeps working: only live camera on other devices is lost.
      ports.https = 0
    }
  }

  return {
    port: ports.http,
    url: `http://${options.address}:${ports.http}`,
    securePort: secure ? ports.https : null,
    secureUrl: secure ? originOf('https') : null,
    close: async () => {
      const closing = [closeServer(server), ...(secure ? [closeServer(secure)] : [])]
      for (const socket of sockets) {socket.destroy()}
      await Promise.all(closing)
    }
  }
}
