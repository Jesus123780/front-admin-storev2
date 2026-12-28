import { once } from 'node:events'
import {
  createServer, get, type IncomingHttpHeaders, type Server
} from 'node:http'
import { request as secureRequestRaw } from 'node:https'
import type { AddressInfo } from 'node:net'
import { checkServerIdentity } from 'node:tls'

import { WebSocket, WebSocketServer } from 'ws'

import { createLanCertificate } from './lanCertificate'
import { startLanGateway } from './lanGateway'

const host = '127.0.0.1'
const portOf = (server: Server): number => (server.address() as AddressInfo).port

const requestDocument = async (url: string): Promise<{ status: number, body: string }> =>
  await new Promise((resolve, reject) => {
    get(url, { headers: {
      'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document'
    } }, res => {
      res.setEncoding('utf8')
      let body = ''
      res.on('data', chunk => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      res.on('error', reject)
    }).on('error', reject)
  })

it('serves invite pages, auth, GraphQL and its socket through one dynamic LAN origin', async () => {
  const frontend = createServer((req, res) => {
    res.end(req.url)
  }).listen(0, host)
  const backend = createServer((req, res) => {
    res.setHeader('set-cookie', 'rt=test; Path=/api/auth; HttpOnly')
    res.end(JSON.stringify({ path: req.url, origin: req.headers.origin, ip: req.headers['x-pos-lan-ip'] }))
  }).listen(0, host)
  const ws = new WebSocketServer({ server: backend, path: '/graphql' })
  ws.on('connection', client => client.send('connected'))
  await Promise.all([once(frontend, 'listening'), once(backend, 'listening')])
  const gateway = await startLanGateway({
    address: host,
    preferred: portOf(frontend),
    frontendPort: portOf(frontend),
    backendPort: () => portOf(backend),
    proxyKey: 'test-only'
  })
  try {
    expect(gateway.port).not.toBe(portOf(frontend))
    const invitation = await new Promise<string>((resolve, reject) => {
      get(gateway.url + '/access/test.token', { headers: {
        'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document'
      } }, res => {
        res.setEncoding('utf8')
        let body = ''
        res.on('data', chunk => { body += chunk })
        res.on('end', () => resolve(body))
        res.on('error', reject)
      }).on('error', reject)
    })
    expect(invitation).toBe('/access/test.token')
    const login = await requestDocument(gateway.url + '/login/password')
    expect(login.status).toBe(200)
    expect(login.body).toBe('/login/password')
    const privatePage = await requestDocument(gateway.url + '/dashboard')
    expect(privatePage.status).toBe(403)
    const config = await fetch(gateway.url + '/api/runtime/config.js')
    expect(await config.text()).toContain(`"backendUrl":"${gateway.url}"`)
    const auth = await fetch(gateway.url + '/api/auth/refresh', { method: 'POST', headers: {
      origin: gateway.url, 'x-pos-lan-ip': '8.8.8.8'
    } })
    expect(await auth.json()).toEqual({
      path: '/api/auth/refresh', origin: `http://localhost:${portOf(frontend)}`, ip: host
    })
    expect(auth.headers.get('set-cookie')).toContain('Path=/api/auth; HttpOnly')
    expect((await fetch(gateway.url + '/graphql', { headers: { origin: 'https://foreign.invalid' } })).status).toBe(403)
    expect((await fetch(gateway.url + '/api/auth/DEV/')).status).toBe(404)
    const socket = new WebSocket(gateway.url.replace('http:', 'ws:') + '/graphql', { origin: gateway.url })
    const [message] = await once(socket, 'message')
    expect(message.toString()).toBe('connected')
    socket.terminate()
  } finally {
    await gateway.close()
    for (const client of ws.clients) {client.terminate()}
    ws.close()
    frontend.closeAllConnections()
    backend.closeAllConnections()
    frontend.close()
    backend.close()
  }
})

it('tells Next the real address of the device and drops a forged one', async () => {
  const seen: IncomingHttpHeaders[] = []
  const frontend = createServer((req, res) => { seen.push(req.headers); res.end('ok') }).listen(0, host)
  await once(frontend, 'listening')
  const gateway = await startLanGateway({
    address: host, frontendPort: portOf(frontend), backendPort: () => undefined, proxyKey: 'test-only'
  })
  try {
    await fetch(gateway.url + '/api/reports/download/a.xlsx', {
      headers: { 'x-pos-lan-ip': '127.0.0.2', 'x-pos-lan-key': 'forged' }
    })
    expect(seen[0]).toMatchObject({ 'x-pos-lan-ip': host, 'x-pos-lan-key': 'test-only' })
  } finally {
    await gateway.close()
    frontend.closeAllConnections()
    frontend.close()
  }
})

describe('https en la red local', () => {
  // Node valida el certificado contra la IP: la prueba confía en el propio certificado.
  const secureRequest = async (
    url: string, ca: string, init: { method?: string, headers?: Record<string, string> } = {}
  ): Promise<{ status: number, body: string, headers: IncomingHttpHeaders }> =>
    await new Promise((resolve, reject) => {
      const target = new URL(url)
      secureRequestRaw({
        host: target.hostname, port: target.port, path: target.pathname + target.search, method: init.method ?? 'GET',
        headers: init.headers, ca, agent: false,
        // Siempre contra la IP a la que se conecta, aunque la prueba falsee la cabecera Host.
        checkServerIdentity: (_name, cert) => checkServerIdentity(target.hostname, cert)
      }, (res) => {
        res.setEncoding('utf8')
        let body = ''
        res.on('data', (chunk: string) => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }))
        res.on('error', reject)
      }).on('error', reject).end()
    })
  const navigate = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }

  const start = async () => {
    const seen: { backend: Array<Record<string, unknown>>, frontend: Array<Record<string, unknown>> } = { backend: [], frontend: [] }
    const frontend = createServer((req, res) => {
      seen.frontend.push({ url: req.url, proto: req.headers['x-forwarded-proto'] })
      if (req.url === '/redirect') {
        res.writeHead(307, { location: `http://localhost:${portOf(frontend)}/login`, 'strict-transport-security': 'max-age=1' }).end()
        return
      }
      if (req.url === '/redirect-host') {
        res.writeHead(307, { location: `http://${req.headers.host}/login?next=%2Forders` }).end()
        return
      }
      res.end(req.url)
    }).listen(0, host)
    const backend = createServer((req, res) => {
      seen.backend.push({
        url: req.url, origin: req.headers.origin, lanOrigin: req.headers['x-pos-lan-origin'], proto: req.headers['x-forwarded-proto']
      })
      res.end('{}')
    }).listen(0, host)
    const graphqlSocket = new WebSocketServer({ server: backend, path: '/graphql' })
    graphqlSocket.on('connection', client => client.send('graphql'))
    const realtime = new WebSocketServer({ server: frontend, path: '/api/ws/socket' })
    realtime.on('connection', client => client.send('realtime'))
    await Promise.all([once(frontend, 'listening'), once(backend, 'listening')])
    const tls = createLanCertificate(host)
    const gateway = await startLanGateway({
      address: host, frontendPort: portOf(frontend), backendPort: () => portOf(backend), proxyKey: 'test-only', tls,
      env: { NEXT_PUBLIC_SESSION_NAME: 'pos_session' } as unknown as NodeJS.ProcessEnv
    })
    const stop = async (): Promise<void> => {
      await gateway.close()
      for (const hub of [graphqlSocket, realtime]) {
        for (const client of hub.clients) {client.terminate()}
        hub.close()
      }
      frontend.closeAllConnections()
      backend.closeAllConnections()
      frontend.close()
      backend.close()
    }
    return { gateway, tls, seen, stop }
  }

  it('sin certificado no hay origen seguro y el http lo anuncia vacío', async () => {
    const frontend = createServer((_req, res) => { res.end('x') }).listen(0, host)
    await once(frontend, 'listening')
    const gateway = await startLanGateway({
      address: host, frontendPort: portOf(frontend), backendPort: () => undefined, proxyKey: 'test-only'
    })
    try {
      expect(gateway.secureUrl).toBeNull()
      expect(await (await fetch(gateway.url + '/api/runtime/secure-origin')).json()).toEqual({ origin: null })
      expect((await fetch(gateway.url + '/api/runtime/release-cookies')).status).toBe(404)
    } finally {
      await gateway.close()
      frontend.close()
    }
  })

  it('un certificado inválido deja el http funcionando', async () => {
    const frontend = createServer((_req, res) => { res.end('x') }).listen(0, host)
    await once(frontend, 'listening')
    const gateway = await startLanGateway({
      address: host, frontendPort: portOf(frontend), backendPort: () => undefined, proxyKey: 'test-only',
      tls: { key: 'no', cert: 'no' }
    })
    try {
      expect(gateway.secureUrl).toBeNull()
      expect((await fetch(gateway.url + '/login')).status).toBe(200)
    } finally {
      await gateway.close()
      frontend.close()
    }
  })

  it('el http anuncia el origen https y este publica su propia configuración', async () => {
    const { gateway, tls, stop } = await start()
    try {
      expect(gateway.secureUrl).toBe(`https://${host}:${gateway.securePort}`)
      expect(gateway.securePort).not.toBe(gateway.port)
      expect(await (await fetch(gateway.url + '/api/runtime/secure-origin')).json()).toEqual({ origin: gateway.secureUrl })
      // Desde https no se ofrece nada: ya es un contexto seguro.
      expect(JSON.parse((await secureRequest(gateway.secureUrl + '/api/runtime/secure-origin', tls.cert)).body)).toEqual({ origin: null })

      const config = (await secureRequest(gateway.secureUrl + '/api/runtime/config.js', tls.cert)).body
      expect(config).toContain(`"backendUrl":"${gateway.secureUrl}"`)
      expect(config).toContain('"cookieSecure":false')
      expect(config).toContain(`"plainOrigin":"${gateway.url}"`)
      // El http no cambia: nada de cookieSecure.
      expect(await (await fetch(gateway.url + '/api/runtime/config.js')).text()).not.toContain('cookieSecure')
    } finally {
      await stop()
    }
  })

  it('sirve páginas, backend y los dos sockets por https sin marcar la petición como segura', async () => {
    const { gateway, tls, seen, stop } = await start()
    try {
      const secureUrl = gateway.secureUrl as string
      expect((await secureRequest(secureUrl + '/orders', tls.cert)).body).toBe('/orders')
      const auth = await secureRequest(secureUrl + '/api/auth/identity/start', tls.cert, { method: 'POST', headers: { origin: secureUrl } })
      expect(auth.status).toBe(200)
      // El backend recibe el origen https real para el regreso de Google y ningún x-forwarded-proto
      // (así escribe la cookie de refresco sin Secure y sirve también desde http).
      expect(seen.backend.at(-1)).toEqual({
        url: '/api/auth/identity/start', origin: expect.stringMatching(/^http:\/\/localhost:/), lanOrigin: secureUrl, proto: undefined
      })
      expect(seen.frontend.at(-1)).toEqual({ url: '/orders', proto: undefined })

      const redirect = await secureRequest(secureUrl + '/redirect', tls.cert)
      expect(redirect.headers.location).toBe(`${secureUrl}/login`)
      expect(redirect.headers['strict-transport-security']).toBeUndefined()
      expect((await secureRequest(secureUrl + '/redirect-host', tls.cert)).headers.location).toBe(`${secureUrl}/login?next=%2Forders`)
      // Por http esa misma redirección ya es correcta y no se toca.
      expect((await fetch(gateway.url + '/redirect-host', { redirect: 'manual' })).headers.get('location')).toBe(`${gateway.url}/login?next=%2Forders`)

      for (const [path, expected] of [['/graphql', 'graphql'], ['/api/ws/socket', 'realtime']]) {
        const socket = new WebSocket(secureUrl.replace('https:', 'wss:') + path, { origin: secureUrl, ca: tls.cert })
        const [message] = await once(socket, 'message')
        expect(message.toString()).toBe(expected)
        socket.terminate()
      }
    } finally {
      await stop()
    }
  })

  it('rechaza otros orígenes, otro host y rutas del servidor abiertas desde otro sitio', async () => {
    const { gateway, tls, stop } = await start()
    try {
      const secureUrl = gateway.secureUrl as string
      // Venir desde la dirección http es «otro sitio»: las páginas abren, las rutas del servidor no.
      expect((await secureRequest(secureUrl + '/orders/create', tls.cert, { headers: navigate })).status).toBe(200)
      expect((await secureRequest(secureUrl + '/invitation/abc.def', tls.cert, { headers: navigate })).status).toBe(200)
      expect((await secureRequest(secureUrl + '/api/auth/logout', tls.cert, { headers: navigate })).status).toBe(403)
      expect((await secureRequest(secureUrl + '/graphql', tls.cert, { headers: navigate })).status).toBe(403)
      expect((await secureRequest(secureUrl + '/api/ws', tls.cert, { headers: navigate })).status).toBe(403)
      // El origen http del mismo host no puede llamar al https (ni al revés).
      expect((await secureRequest(secureUrl + '/graphql', tls.cert, { method: 'POST', headers: { origin: gateway.url } })).status).toBe(403)
      expect((await fetch(gateway.url + '/graphql', { method: 'POST', headers: { origin: secureUrl } })).status).toBe(403)
      expect((await secureRequest(secureUrl + '/graphql', tls.cert, { method: 'POST', headers: { origin: 'https://foreign.invalid' } })).status).toBe(403)
      expect((await secureRequest(secureUrl + '/orders', tls.cert, { headers: { host: `evil.invalid:${gateway.securePort}` } })).status).toBe(403)
      expect((await secureRequest(secureUrl + '/orders', tls.cert, { headers: { host: `${host}:${gateway.port}` } })).status).toBe(403)

      const refused = new WebSocket(secureUrl.replace('https:', 'wss:') + '/graphql', { origin: gateway.url, ca: tls.cert })
      await once(refused, 'error')
    } finally {
      await stop()
    }
  })

  it('devuelve las cookies de sesión a http sin Secure y solo regresa al http de este gateway', async () => {
    const { gateway, tls, stop } = await start()
    try {
      const secureUrl = gateway.secureUrl as string
      const back = `${gateway.url}/dashboard?x=1`
      const released = await secureRequest(
        `${secureUrl}/api/runtime/release-cookies?back=${encodeURIComponent(back)}`, tls.cert,
        { headers: { ...navigate, cookie: 'pos_session=abc.def; merchant=m1; otra=no; usuario=u%20x; restaurant=mal"o' } }
      )
      expect(released.status).toBe(302)
      expect(released.headers.location).toBe(back)
      const cookies = released.headers['set-cookie'] ?? []
      expect(cookies.map(cookie => cookie.split('=')[0]).sort()).toEqual(['merchant', 'pos_session', 'usuario'])
      for (const cookie of cookies) {
        expect(cookie).not.toMatch(/secure/i)
        expect(cookie).toContain(`Domain=${host}`)
      }

      const reject = async (target: string): Promise<void> => {
        const response = await secureRequest(`${secureUrl}/api/runtime/release-cookies?back=${encodeURIComponent(target)}`, tls.cert)
        expect(response.status).toBe(204)
        expect(response.headers.location).toBeUndefined()
      }
      await reject('http://evil.invalid/dashboard')
      await reject(`http://${host}:1/dashboard`)
      await reject(`${secureUrl}/dashboard`)
      await reject('javascript:alert(1)')

      // Por http esa ruta no existe: solo una respuesta https puede reescribir cookies Secure.
      expect((await fetch(`${gateway.url}/api/runtime/release-cookies?back=${encodeURIComponent(back)}`, { redirect: 'manual' })).status).toBe(404)
      expect((await secureRequest(`${secureUrl}/api/runtime/release-cookies`, tls.cert, { method: 'POST' })).status).toBe(404)
    } finally {
      await stop()
    }
  })
})
