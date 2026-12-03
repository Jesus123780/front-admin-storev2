import { once } from 'node:events'
import {
 createServer, get, type Server 
} from 'node:http'
import type { AddressInfo } from 'node:net'

import { WebSocket, WebSocketServer } from 'ws'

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
