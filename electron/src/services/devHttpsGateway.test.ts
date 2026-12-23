import { once } from 'node:events'
import {
  createServer, type IncomingHttpHeaders, type IncomingMessage, request, type Server, type ServerResponse
} from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'

import { WebSocket, WebSocketServer } from 'ws'

import { runtimeConfigScript } from '../../../src/server/runtime/runtimeConfig'
import { isBackendRoute } from './lanGateway'

interface DevGateway {
  onRequest: (req: IncomingMessage, res: ServerResponse) => void
  onUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
}
interface DevGatewayModule {
  createDevHttpsGateway: (options: {
    frontendPort: number, backendPort: number, hostnames: string[], port: () => number
  }) => DevGateway
  isBackendRoute: (path: string) => boolean
  runtimeConfigScript: (config: object) => string
}

// Plain CommonJS on purpose: `npm run dev:https` runs it with bare node.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const dev = require('../../../scripts/dev-https/gateway.cjs') as DevGatewayModule

const host = '127.0.0.1'
const portOf = (server: Server): number => (server.address() as AddressInfo).port
const listen = async (server: Server): Promise<void> => {
  server.listen(0, host)
  await once(server, 'listening')
}

const call = async (
  port: number, path: string, headers: Record<string, string> = {}
): Promise<{ status: number, body: string, headers: IncomingHttpHeaders }> =>
  await new Promise((resolve, reject) => {
    const out = request({ host, port, path, headers: { host: `${host}:${port}`, ...headers } }, res => {
      res.setEncoding('utf8')
      let body = ''
      res.on('data', chunk => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }))
      res.on('error', reject)
    })
    out.on('error', reject)
    out.end()
  })

describe('dev https gateway', () => {
  let frontend: Server
  let backend: Server
  let hubServer: Server
  let gateway: Server
  let hub: WebSocketServer
  let backendSockets: WebSocketServer
  const seen: { frontend?: IncomingHttpHeaders, backend?: IncomingHttpHeaders, hub?: IncomingHttpHeaders } = {}

  beforeAll(async () => {
    hubServer = createServer()
    hub = new WebSocketServer({ server: hubServer })
    hub.on('connection', (ws, req) => { seen.hub = req.headers; ws.send('hub') })
    await listen(hubServer)

    frontend = createServer((req, res) => {
      seen.frontend = req.headers
      if (req.url === '/api/ws') {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ active: true, port: portOf(hubServer), path: '/api/ws/socket', sameOrigin: false }))
        return
      }
      if (req.url === '/redirect') {
        res.writeHead(307, { location: `http://${req.headers.host}/login` }).end()
        return
      }
      res.end(`front:${req.url}`)
    })
    await listen(frontend)

    backend = createServer((req, res) => {
      seen.backend = req.headers
      res.end(`back:${req.url}`)
    })
    backendSockets = new WebSocketServer({ server: backend, path: '/graphql' })
    backendSockets.on('connection', ws => ws.send('backend'))
    await listen(backend)

    gateway = createServer()
    const handlers = dev.createDevHttpsGateway({
      frontendPort: portOf(frontend),
      backendPort: portOf(backend),
      hostnames: [host],
      port: () => portOf(gateway)
    })
    gateway.on('request', handlers.onRequest)
    gateway.on('upgrade', handlers.onUpgrade)
    await listen(gateway)
  })

  afterAll(async () => {
    for (const wss of [hub, backendSockets]) {
      for (const client of wss.clients) {client.terminate()}
      wss.close()
    }
    for (const server of [gateway, frontend, backend, hubServer]) {
      server.closeAllConnections()
      server.close()
    }
  })

  it('routes like the desktop LAN gateway', () => {
    const paths = [
      '/graphql', '/graphql/', '/graphql/x', '/api/auth', '/api/auth/login', '/api/auth/csrf', '/api/auth/signout',
      '/subscription', '/subscription/x', '/subscription2', '/subscription22', '/api/ws', '/dashboard', '/', '/api/authx'
    ]
    for (const path of paths) {expect([path, dev.isBackendRoute(path)]).toEqual([path, isBackendRoute(path)])}
  })

  it('publishes the runtime config with the same contract as the app', async () => {
    const config = { backendUrl: 'https://h:1', lanEnabled: null, lanClient: true }
    expect(dev.runtimeConfigScript(config)).toBe(runtimeConfigScript(config))

    const port = portOf(gateway)
    const res = await call(port, '/api/runtime/config.js')
    expect(res.status).toBe(200)
    expect(res.body).toContain(`"backendUrl":"https://${host}:${port}"`)
    expect(res.body).toContain('"lanEnabled":null')
    expect(res.body).toContain('"lanClient":true')
    expect(res.body).toContain('"cookieSecure":false')
  })

  it('sends pages to the front (as https) and API calls to the backend, without client proxy headers', async () => {
    const port = portOf(gateway)
    const origin = `https://${host}:${port}`

    const page = await call(port, '/dashboard?x=1', { 'x-forwarded-proto': 'http', 'x-pos-lan-key': 'forged' })
    expect(page.body).toBe('front:/dashboard?x=1')
    expect(seen.frontend?.['x-forwarded-proto']).toBe('https')
    expect(seen.frontend?.['x-forwarded-host']).toBe(`${host}:${port}`)
    expect(seen.frontend?.['x-pos-lan-key']).toBeUndefined()

    const api = await call(port, '/graphql', { origin, 'x-pos-lan-key': 'forged', 'x-forwarded-proto': 'https' })
    expect(api.body).toBe('back:/graphql')
    expect(seen.backend?.origin).toBe(origin)
    expect(seen.backend?.host).toBe(`${host}:${portOf(backend)}`)
    expect(seen.backend?.['x-pos-lan-key']).toBeUndefined()
    expect(seen.backend?.['x-forwarded-proto']).toBeUndefined()
  })

  it('rewrites front redirects to https', async () => {
    const port = portOf(gateway)
    const res = await call(port, '/redirect')
    expect(res.status).toBe(307)
    expect(res.headers.location).toBe(`https://${host}:${port}/login`)
  })

  it('refuses other hosts, other origins, cross-site calls and unsafe paths', async () => {
    const port = portOf(gateway)
    expect((await call(port, '/dashboard', { host: `evil.test:${port}` })).status).toBe(403)
    expect((await call(port, '/graphql', { origin: 'https://evil.test' })).status).toBe(403)
    expect((await call(port, '/graphql', { origin: `http://${host}:${port}` })).status).toBe(403)
    expect((await call(port, '/graphql', { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await call(port, '/a/%2e%2e/graphql')).status).toBe(403)
    const link = await call(port, '/login', {
      'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document'
    })
    expect(link.status).toBe(200)
  })

  it('publishes the realtime hub on its own origin and tunnels both sockets', async () => {
    const port = portOf(gateway)
    const info = JSON.parse((await call(port, '/api/ws')).body)
    expect(info).toEqual({ active: true, port, path: '/api/ws/socket', sameOrigin: true })

    const first = async (path: string): Promise<string> => {
      const ws = new WebSocket(`ws://${host}:${port}${path}`, { origin: `https://${host}:${port}` })
      const [data] = await once(ws, 'message')
      ws.terminate()
      return String(data)
    }
    expect(await first('/api/ws/socket')).toBe('hub')
    expect(seen.hub?.host).toBe(`localhost:${portOf(hubServer)}`)
    expect(seen.hub?.origin).toBe(`http://localhost:${portOf(frontend)}`)
    expect(await first('/graphql')).toBe('backend')

    const refused = new WebSocket(`ws://${host}:${port}/other`, { origin: `https://${host}:${port}` })
    await once(refused, 'error')
    const foreign = new WebSocket(`ws://${host}:${port}/graphql`, { origin: 'https://evil.test' })
    await once(foreign, 'error')
  })
})
