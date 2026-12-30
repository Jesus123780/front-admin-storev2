import {
 type ChildProcessWithoutNullStreams, spawn, spawnSync 
} from 'node:child_process'
import {
 randomBytes, randomUUID, timingSafeEqual 
} from 'node:crypto'
import { mkdirSync } from 'node:fs'
import {
 type IncomingMessage, request, type ServerResponse 
} from 'node:http'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Duplex } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'

import { WebSocket, WebSocketServer } from 'ws'

import { logEvent } from '../runtime/log'
import { RotatingLog } from '../runtime/rotatingLog'

const PATH = '/api/desktop-whatsapp'
/** Internal session events (backend only, token required). */
const EVENTS_PATH = `${PATH}/api/v1/sessions/events`
const HOST = '127.0.0.1'
/** Entry point of the packaged service, relative to its resources folder. */
export const SERVICE_ENTRY = join('dist', 'presentation', 'cli', 'commands', 'server.js')
/**
 * Time the service gets to close every browser and release the profiles
 * before it is killed (each browser has its own 5 s close timeout, in parallel).
 */
const STOP_TIMEOUT_MS = 15_000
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
  private readonly serviceLog: RotatingLog

  constructor (
    private readonly resources: string,
    private readonly dataDir: string
  ) {
    this.serviceLog = new RotatingLog(join(dataDir, 'logs', 'service.log'))
  }

  private authorized (req: IncomingMessage): boolean {
    const supplied = req.headers['x-api-key']
    return typeof supplied === 'string' && Buffer.byteLength(supplied) === this.token.length &&
      timingSafeEqual(Buffer.from(supplied), Buffer.from(this.token))
  }

  backendEnv(frontendPort: number): Record<'WHATSAPP_SERVICE_URL' | 'WHATSAPP_SERVICE_TOKEN', string> {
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
      const kill = setTimeout(() => this.killTree(child), STOP_TIMEOUT_MS)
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
    const internal = path.startsWith('/api/v1/sessions')
    if (!onLoopback(req) || (internal && !this.authorized(req))) {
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

  /**
   * The computer woke up: lets the service reconcile its sessions right away.
   * Best effort: the service also notices sleeps by itself.
   */
  notifyResume (): void {
    const port = this.port
    if (!port || this.lifetime.signal.aborted) {return}
    const req = request({
      host: HOST, port, path: '/api/v1/system/resume', method: 'POST', agent: false, timeout: 5000,
      headers: { 'x-api-key': this.token, 'content-length': '0' }
    }, (response) => {
      response.resume()
      logEvent('whatsapp', 'resume_notified', { status: response.statusCode })
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', (error) => logEvent('whatsapp', 'resume_notify_failed', { error: error.message }))
    req.end()
  }

  handleUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
    const events = req.url === EVENTS_PATH
    if (req.url !== PATH && !events) {return false}
    const port = this.port
    // Session events are for the backend only: the token is required, not just loopback.
    if (!port || this.lifetime.signal.aborted || (events ? !this.authorized(req) : !onLoopback(req))) {
      socket.destroy()
      return true
    }
    this.sockets.handleUpgrade(req, socket, head, (client) => {
      const upstream = new WebSocket(`ws://${HOST}:${port}${events ? '/api/v1/sessions/events' : ''}`, {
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
    mkdirSync(this.dataDir, { recursive: true, mode: 0o700 })
    const bootId = randomUUID()
    const child = spawn(
      // Its own Node: running on Electron's (ELECTRON_RUN_AS_NODE) works but is not validated with a linked session.
      join(this.resources, process.platform === 'win32' ? 'node.exe' : 'node'),
      [join(this.resources, SERVICE_ENTRY)],
      {
        cwd: this.dataDir,
        // The worker needs its own config, never the backend's credentials or Node flags.
        env: {
          ...Object.fromEntries(Object.entries(process.env).filter(([key]) =>
            /^(PATH|HOME|USERPROFILE|SYSTEMROOT|WINDIR|TEMP|TMP|TMPDIR|LOCALAPPDATA|APPDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|LANG|LC_.*)$/i.test(key)
          )),
          NODE_ENV: 'production',
          HTTP_PORT: '0',
          HTTP_BIND_HOST: HOST,
          POS_WHATSAPP_BOOT_ID: bootId,
          // Explicit, absolute data location (credentials, cache, SQLite): never the install folder.
          WHATSAPP_DATA_DIR: this.dataDir,
          INTERNAL_API_KEY: this.token,
          // The service uses the Chrome or Edge of this computer; without one it downloads its own here.
          WHATSAPP_BROWSER_DIR: join(this.dataDir, 'browser'),
          ...(process.platform === 'win32' ? { WHATSAPP_BUNDLED_BROWSER_DIR: join(this.resources, 'browser-cache') } : {})
        },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true
      }
    )
    this.child = child
    child.stdin.on('error', () => undefined)
    const errors = createInterface({ input: child.stderr })
    errors.on('line', (line) => { this.serviceLog.write(line) })
    const output = createInterface({ input: child.stdout })
    let ready = false
    const timeout = setTimeout(() => {
      logEvent('whatsapp', 'ready_timeout', { servicePid: child.pid })
      child.kill('SIGKILL')
    }, 30_000)
    output.on('line', (line) => {
      // Service logs are sanitized at the source (no QR, tokens or message bodies).
      this.serviceLog.write(line)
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
      errors.close()
      this.child = undefined
      this.port = undefined
    }
  }

  /**
   * Last resort after STOP_TIMEOUT_MS. On Windows the whole tree is killed
   * (Chromium is a child of the service there); on POSIX Chromium runs in its
   * own process group and the service releases stale profile locks itself.
   */
  private killTree (child: ChildProcessWithoutNullStreams): void {
    logEvent('whatsapp', 'stop_timeout', { servicePid: child.pid })
    if (process.platform === 'win32' && child.pid) {
      const result = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
      if (result.status === 0) {return}
      logEvent('whatsapp', 'kill_tree_failed', { servicePid: child.pid, exitStatus: result.status })
    }
    child.kill('SIGKILL')
  }
}
