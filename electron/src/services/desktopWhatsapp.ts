import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import {
 randomBytes, randomUUID, timingSafeEqual 
} from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import {
 type IncomingMessage, request, type ServerResponse 
} from 'node:http'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Duplex } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'

import { WebSocket, WebSocketServer } from 'ws'

import { logEvent } from '../runtime/log'

const PATH = '/api/desktop-whatsapp'
const HOST = '127.0.0.1'
const DASHBOARD_ENDPOINTS = new Set([
  'GET /api/status', 'GET /api/qr', 'GET /api/messages/stats',
  'POST /api/send', 'POST /api/campaign'
])

const onLoopback = (req: IncomingMessage): boolean => {
  const address = req.socket.remoteAddress
  const port = req.socket.localPort
  const host = req.headers.host
  const origin = req.headers.origin
  return (address === HOST || address === '::1' || address === `::ffff:${HOST}`) &&
    (host === `localhost:${port}` || host === `${HOST}:${port}`) &&
    (origin === undefined || origin === `http://${host}`) &&
    req.headers['sec-fetch-site'] !== 'cross-site'
}

export class DesktopWhatsapp {
  private readonly token = randomBytes(32).toString('hex')
  private readonly lifetime = new AbortController()
  private readonly sockets = new WebSocketServer({ noServer: true })
  private worker?: Promise<void>
  private port?: number
  private child?: ChildProcessWithoutNullStreams

  constructor (
    private readonly resources: string,
    private readonly dataDir: string
  ) {}

  backendEnv(frontendPort: number): NodeJS.ProcessEnv {
    return {
      WHATSAPP_SERVICE_URL: `http://${HOST}:${frontendPort}${PATH}`,
      WHATSAPP_SERVICE_TOKEN: this.token
    }
  }

  start(): void {
    if (this.worker || this.lifetime.signal.aborted) {return}
    this.worker = this.supervise()
  }

  async stop(): Promise<void> {
    this.lifetime.abort()
    for (const socket of this.sockets.clients) {socket.terminate()}
    this.sockets.close()
    if (this.child) {
      const child = this.child
      child.stdin.end()
      const kill = setTimeout(() => child.kill('SIGKILL'), 8_000)
      try {
        await this.worker
      } finally {
        clearTimeout(kill)
      }
    } else {
      await this.worker
    }
  }

  handleRequest = (req: IncomingMessage, res: ServerResponse): boolean => {
    const url = req.url ?? ''
    if (!url.startsWith(`${PATH}/`)) {return false}
    const path = url.slice(PATH.length)
    const supplied = req.headers['x-api-key']
    const internal = path.startsWith('/api/v1/sessions/')
    const backendAuthorized = typeof supplied === 'string' && Buffer.byteLength(supplied) === this.token.length &&
      timingSafeEqual(Buffer.from(supplied), Buffer.from(this.token))
    if (!onLoopback(req) || (internal && !backendAuthorized)) {
      res.writeHead(403).end()
      return true
    }
    if (!internal && !DASHBOARD_ENDPOINTS.has(`${req.method} ${path}`)) {
      res.writeHead(404).end()
      return true
    }
    const port = this.port
    if (!port) {
      res.writeHead(503, { 'content-type': 'application/json' })
        .end(JSON.stringify({ error: 'El servicio de WhatsApp no está disponible.' }))
      return true
    }

    const upstream = request({
      host: HOST, port, path, method: req.method, agent: false,
      headers: {
        ...(req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : {}),
        ...(req.headers['content-length'] ? { 'content-length': req.headers['content-length'] } : {}),
        'x-api-key': this.token
      }
    }, (response) => {
      res.writeHead(response.statusCode ?? 502, {
        'content-type': response.headers['content-type'] ?? 'application/json',
        'cache-control': 'no-store'
      })
      response.on('error', () => res.destroy())
      response.pipe(res)
    })
    upstream.setTimeout(120_000, () => upstream.destroy())
    upstream.on('error', () => {
      if (!res.headersSent) {res.writeHead(503).end()}
      else {res.destroy()}
    })
    res.on('close', () => upstream.destroy())
    req.on('error', () => upstream.destroy())
    req.pipe(upstream)
    return true
  }

  handleUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
    if (req.url !== PATH) {return false}
    const port = this.port
    if (!port || !onLoopback(req) || this.lifetime.signal.aborted) {
      socket.destroy()
      return true
    }
    this.sockets.handleUpgrade(req, socket, head, (client) => {
      const upstream = new WebSocket(`ws://${HOST}:${port}`, {
        headers: { 'x-api-key': this.token },
        handshakeTimeout: 5000
      })
      client.on('error', () => client.terminate())
      client.on('close', () => upstream.terminate())
      upstream.on('error', () => client.terminate())
      upstream.on('close', () => client.terminate())
      upstream.on('message', (data, binary) => {
        if (client.readyState === WebSocket.OPEN) {client.send(data, { binary })}
      })
    })
    return true
  }

  private async supervise(): Promise<void> {
    let retryMs = 1000
    while (!this.lifetime.signal.aborted) {
      try {
        await this.runChild(() => { retryMs = 1000 })
      } catch (error) {
        logEvent('whatsapp', 'start_failed', { errno: (error as NodeJS.ErrnoException).code ?? 'UNKNOWN' })
      }
      if (this.lifetime.signal.aborted) {return}
      logEvent('whatsapp', 'restart_scheduled', { delayMs: retryMs })
      await delay(retryMs, undefined, { signal: this.lifetime.signal }).catch(() => undefined)
      retryMs = Math.min(retryMs * 2, 30_000)
    }
  }

  private async runChild(onReady: () => void): Promise<void> {
    const browser = JSON.parse(readFileSync(join(this.resources, 'browser.json'), 'utf8')) as { executable: string }
    mkdirSync(this.dataDir, { recursive: true, mode: 0o700 })
    const bootId = randomUUID()
    const child = spawn(
      join(this.resources, process.platform === 'win32' ? 'node.exe' : 'node'),
      [join(this.resources, 'dist', 'presentation', 'cli', 'commands', 'server.js')],
      {
        cwd: this.dataDir,
        // The worker needs its own config, never the backend's credentials or Node flags.
        env: {
          ...Object.fromEntries(Object.entries(process.env).filter(([key]) =>
            /^(PATH|HOME|USERPROFILE|SYSTEMROOT|WINDIR|TEMP|TMP|TMPDIR|LOCALAPPDATA|APPDATA|LANG|LC_.*)$/i.test(key)
          )),
          NODE_ENV: 'production',
          HTTP_PORT: '0',
          HTTP_BIND_HOST: HOST,
          POS_WHATSAPP_BOOT_ID: bootId,
          INTERNAL_API_KEY: this.token,
          PUPPETEER_EXECUTABLE_PATH: join(this.resources, browser.executable)
        },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true
      }
    )
    this.child = child
    child.stdin.on('error', () => undefined)
    child.stderr.resume()
    const output = createInterface({ input: child.stdout })
    let ready = false
    const timeout = setTimeout(() => {
      logEvent('whatsapp', 'ready_timeout', { servicePid: child.pid })
      child.kill('SIGKILL')
    }, 30_000)
    output.on('line', (line) => {
      if (ready || this.lifetime.signal.aborted || !line.startsWith('{')) {return}
      try {
        const result = JSON.parse(line) as { instance?: string, port?: number }
        if (result.instance !== bootId || !Number.isInteger(result.port) || !result.port ||
            result.port < 1 || result.port > 65535) {return}
        ready = true
        clearTimeout(timeout)
        this.port = result.port
        onReady()
        logEvent('whatsapp', 'service_ready', { port: this.port, servicePid: child.pid })
      } catch {
        // Ordinary service logs are not part of the readiness protocol.
      }
    })
    try {
      await new Promise<void>((resolve, reject) => {
        child.once('error', reject)
        child.once('exit', (code, signal) => {
          logEvent('whatsapp', 'process_exit', { exitStatus: code, signal, servicePid: child.pid })
          resolve()
        })
      })
    } finally {
      clearTimeout(timeout)
      output.close()
      this.child = undefined
      this.port = undefined
    }
  }
}
