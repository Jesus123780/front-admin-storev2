/* eslint-disable no-console */
/**
 * Fake of ms-whatsapp-notifications for the isolated e2e stack.
 * Implements the same HTTP contract the backend gateway uses
 * (/api/v1/sessions/:id/{start,send,logout}, GET /api/v1/sessions/:id):
 * a started session is immediately "ready" (no real phone or QR).
 * Every sent message is recorded and exposed at GET /__messages so the
 * flows can assert exactly what the customer would receive.
 *
 * Run: node e2e/flows/support/fake-whatsapp.js  (PORT env, default 4300)
 */
const http = require('node:http')

const port = Number(process.env.PORT || 4300)
const sessions = new Map()
const messages = []

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

const readBody = req => new Promise(resolve => {
  let raw = ''
  req.on('data', chunk => { raw += chunk })
  req.on('end', () => {
    try { resolve(raw ? JSON.parse(raw) : {}) } catch { resolve({}) }
  })
})

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`)

  if (url.pathname === '/__messages') {
    if (req.method === 'DELETE') {
      messages.length = 0
      return json(res, 200, { ok: true })
    }
    return json(res, 200, messages)
  }
  if (url.pathname === '/health') return json(res, 200, { ok: true })

  const match = /^\/api\/v1\/sessions\/([^/]+)(?:\/(start|send|logout))?$/.exec(url.pathname)
  if (!match) return json(res, 404, { error: 'not found' })
  const sessionId = decodeURIComponent(match[1])
  const action = match[2]

  if (req.method === 'GET' && !action) {
    const session = sessions.get(sessionId)
    if (!session) return json(res, 404, { error: 'unknown session' })
    return json(res, 200, session)
  }

  if (req.method === 'POST' && action === 'start') {
    const session = { status: 'ready', qr: null, phone: '573000000000' }
    sessions.set(sessionId, session)
    return json(res, 200, session)
  }

  if (req.method === 'POST' && action === 'logout') {
    sessions.delete(sessionId)
    return json(res, 200, { ok: true })
  }

  if (req.method === 'POST' && action === 'send') {
    const session = sessions.get(sessionId)
    if (!session || session.status !== 'ready') return json(res, 409, { error: 'La sesión no está lista.' })
    const body = await readBody(req)
    const phone = String(body.phone || '')
    if (!/^\d{8,15}$/.test(phone)) return json(res, 400, { error: 'Número inválido.' })
    messages.push({ sessionId, phone, message: String(body.message || ''), at: new Date().toISOString() })
    return json(res, 200, { ok: true })
  }

  return json(res, 405, { error: 'method not allowed' })
})

server.listen(port, () => {
  console.log(`fake-whatsapp listening on ${port}`)
})
