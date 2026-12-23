/* eslint-disable no-undef, no-console, @typescript-eslint/no-require-imports -- Node CommonJS dev script */
'use strict'

/**
 * Development-only HTTPS gateway (request handlers, no listener).
 *
 * Browsers expose the camera (getUserMedia) only in a secure context, so a phone that
 * opens http://<lan-ip>:3000 cannot scan. This serves the dev front and the backend under
 * ONE https origin, with the same routing the desktop LAN gateway uses
 * (electron/src/services/lanGateway.ts): the page never talks to an http:// endpoint, so
 * nothing is blocked as mixed content.
 *
 * Not part of the packaged app. Limits: the backend sees every request as coming from
 * loopback (no per-device IP), and the certificate is self-signed.
 */

const http = require('node:http')

// Keep in sync with electron/src/services/lanGateway.ts (parity covered by the test).
const BACKEND_ROUTES = /^\/(?:graphql\/?$|api\/auth(?:\/|$)|subscription2$|subscription(?:\/|$))/i
const NEXT_AUTH_ROUTES = new Set(['/api/auth/csrf', '/api/auth/signout'])
const LOOPBACK = '127.0.0.1'
const RUNTIME_CONFIG_PATH = '/api/runtime/config.js'
const REALTIME_INFO_PATH = '/api/ws'
const REALTIME_SOCKET_PATH = '/api/ws/socket'
const NEXT_HMR_PATH = '/_next/webpack-hmr'
const BACKEND_SOCKET_PATH = '/graphql'

const requestPath = (req) => (req.url ?? '').split('?')[0]

const isBackendRoute = (path) => BACKEND_ROUTES.test(path) && !NEXT_AUTH_ROUTES.has(path)

const isValidPath = (req) => Boolean(
  req.url?.startsWith('/') && !req.url.startsWith('//') &&
  !/(?:\\|%2f|%5c|%2e|%25|(?:^|\/)\.{1,2}(?:\/|$))/i.test(requestPath(req))
)

/** Same contract as runtimeConfigScript (src/server/runtime/runtimeConfig.ts). */
const runtimeConfigScript = (config) => {
  const json = JSON.stringify(config)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  return `if(!window.__POS_RUNTIME__){window.__POS_RUNTIME__=Object.freeze(${json});}`
}

/**
 * @param {object} options
 * @param {number} options.frontendPort - `next dev` port on this machine.
 * @param {number} options.backendPort - Backend port on this machine.
 * @param {string[]} options.hostnames - Names/IPs the certificate covers.
 * @param {() => number} options.port - Port the gateway listens on.
 * @returns {{ onRequest: Function, onUpgrade: Function }} Handlers for an https server.
 */
function createDevHttpsGateway(options) {
  const frontendOrigin = `http://localhost:${options.frontendPort}`
  const hostAllowed = (host) => options.hostnames.some(name => host === `${name}:${options.port()}`)

  // Refuses other hosts (DNS rebinding) and other sites, except opening a link.
  const allowed = (req) => {
    const host = req.headers.host
    if (!host || !hostAllowed(host)) {return false}
    if (req.headers.origin !== undefined && req.headers.origin !== `https://${host}`) {return false}
    const navigation = req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' &&
      req.headers['sec-fetch-dest'] === 'document'
    return req.headers['sec-fetch-site'] !== 'cross-site' || navigation
  }

  const cleanHeaders = (req) => {
    const headers = { ...req.headers }
    for (const name of Object.keys(headers)) {
      if (name === 'forwarded' || name.startsWith('x-forwarded-') || name.startsWith('x-pos-')) {delete headers[name]}
    }
    return headers
  }

  const backendHeaders = (req) => {
    const headers = cleanHeaders(req)
    headers.host = `${LOOPBACK}:${options.backendPort}`
    // Origin is forwarded untouched (already checked against this gateway's own origin):
    // the backend allows it in development and uses it as the Google sign-in return origin.
    return headers
  }

  const frontendHeaders = (req) => {
    const headers = cleanHeaders(req)
    headers['x-forwarded-proto'] = 'https'
    headers['x-forwarded-host'] = req.headers.host
    return headers
  }

  const upstream = (req, port, headers) =>
    http.request({ hostname: LOOPBACK, port, path: req.url, method: req.method, headers, agent: false })

  /** Port of the standalone realtime hub of `next dev` (OS-assigned on every launch). */
  const realtimeInfo = () => new Promise((resolve) => {
    const out = http.get(
      { hostname: LOOPBACK, port: options.frontendPort, path: REALTIME_INFO_PATH, agent: false, headers: { 'accept-encoding': 'identity' } },
      (response) => {
        const chunks = []
        response.on('data', chunk => chunks.push(chunk))
        response.on('error', () => resolve(null))
        response.on('end', () => {
          try {
            resolve({ status: response.statusCode ?? 502, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) })
          } catch {
            resolve(null)
          }
        })
      }
    )
    out.on('error', () => resolve(null))
  })

  const sendJson = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body))
  }

  const rewriteLocation = (location, host) => {
    for (const origin of [`http://${host}`, frontendOrigin, `http://${LOOPBACK}:${options.frontendPort}`]) {
      if (location === origin || location.startsWith(origin + '/')) {return `https://${host}${location.slice(origin.length)}`}
    }
    return location
  }

  const onRequest = (req, res) => {
    if (!allowed(req) || !isValidPath(req)) {res.writeHead(403).end(); return}
    const path = requestPath(req).toLowerCase().replace(/\/$/, '')
    if (path.includes('//')) {res.writeHead(400).end(); return}
    const host = req.headers.host

    if (path === RUNTIME_CONFIG_PATH) {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store',
        'cross-origin-resource-policy': 'same-origin',
        'x-content-type-options': 'nosniff'
      }).end(// cookieSecure false: this host is ALSO served over http (next dev, invitation links);
      // a `secure` session cookie written here could never be replaced from there.
      runtimeConfigScript({ backendUrl: `https://${host}`, lanEnabled: null, lanClient: true, cookieSecure: false }))
      return
    }

    if (path === REALTIME_INFO_PATH && req.method === 'GET') {
      // The hub listens on its own plain-ws port: publish it as served by this origin.
      realtimeInfo().then((info) => {
        if (!info) {sendJson(res, 503, { active: false, port: null }); return}
        const body = info.body?.port ? { ...info.body, port: options.port(), sameOrigin: true } : info.body
        sendJson(res, info.status, body)
      })
      return
    }

    const backend = isBackendRoute(path)
    const out = backend
      ? upstream(req, options.backendPort, backendHeaders(req))
      : upstream(req, options.frontendPort, frontendHeaders(req))
    out.on('response', (response) => {
      const headers = { ...response.headers }
      if (headers.location && !backend) {headers.location = rewriteLocation(headers.location, host)}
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

  const tunnel = (req, socket, head, port, headers) => {
    const out = upstream(req, port, headers)
    out.on('response', (response) => {response.resume(); socket.destroy()})
    out.on('error', () => socket.destroy())
    socket.on('error', () => out.destroy())
    socket.on('close', () => out.destroy())
    out.on('upgrade', (response, remote, pending) => {
      if (socket.destroyed) {remote.destroy(); return}
      socket.on('close', () => remote.destroy())
      const raw = response.rawHeaders
      let handshake = 'HTTP/1.1 101 Switching Protocols\r\n'
      for (let i = 0; i < raw.length; i += 2) {handshake += `${raw[i]}: ${raw[i + 1]}\r\n`}
      socket.write(handshake + '\r\n')
      if (pending.length) {socket.write(pending)}
      if (head.length) {remote.write(head)}
      remote.on('error', () => socket.destroy())
      remote.on('close', () => socket.destroy())
      socket.pipe(remote).pipe(socket)
    })
    out.end()
  }

  const onUpgrade = (req, socket, head) => {
    const path = requestPath(req)
    if (!allowed(req) || !isValidPath(req)) {socket.destroy(); return}

    if (path === BACKEND_SOCKET_PATH) {
      tunnel(req, socket, head, options.backendPort, backendHeaders(req))
      return
    }
    if (path === NEXT_HMR_PATH) {
      tunnel(req, socket, head, options.frontendPort, frontendHeaders(req))
      return
    }
    if (path === REALTIME_SOCKET_PATH) {
      realtimeInfo().then((info) => {
        const port = Number(info?.body?.port)
        if (socket.destroyed || !Number.isInteger(port) || port <= 0) {socket.destroy(); return}
        // The hub accepts an Origin whose hostname matches its Host header.
        const headers = cleanHeaders(req)
        headers.host = `localhost:${port}`
        headers.origin = frontendOrigin
        tunnel(req, socket, head, port, headers)
      })
      return
    }
    socket.destroy()
  }

  return { onRequest, onUpgrade }
}

module.exports = { createDevHttpsGateway, isBackendRoute, runtimeConfigScript }
