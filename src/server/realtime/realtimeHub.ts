import {
 createServer, type IncomingMessage, type Server 
} from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'

import { WebSocket, WebSocketServer } from 'ws'

/**
 * Local realtime channel (status heartbeat + server → client broadcasts).
 *
 * Root cause of `EADDRINUSE :::40000`: every /api/ws request awaited
 * get-port-please *before* storing the singleton, so concurrent requests got
 * the same "free" port and the second `new WebSocketServer({ port })` threw
 * an unhandled error. Here:
 *
 * - One hub per process, stored under a global symbol so it survives module
 *   re-evaluation (Next.js bundles, HMR) and can be shared with the desktop
 *   shell, which attaches the hub to its own HTTP server (no extra port).
 * - The in-flight start promise is shared, so concurrent callers reuse it,
 *   and it is cleared on failure so the next call retries.
 * - Standalone mode binds port 0 (OS-assigned) on the real listener: no
 *   check-then-bind race, no persisted port that can go stale.
 */

export const REALTIME_PATH = '/api/ws/socket'

export interface RealtimeEndpoint {
  /** Port to connect to; equals the page port when `sameOrigin` is true. */
  port: number
  path: string
  /** True when the hub shares the page origin (desktop shell). */
  sameOrigin: boolean
}

export interface RealtimeHub {
  endpoint: RealtimeEndpoint
  broadcast: (data: string) => number
  handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => boolean
  close: () => Promise<void>
}

interface HubSlot {
  hub?: RealtimeHub
  starting?: Promise<RealtimeHub>
}

const SLOT = Symbol.for('pos.realtimeHub')

const slot = (): HubSlot => {
  const store = globalThis as typeof globalThis & { [SLOT]?: HubSlot }
  store[SLOT] ??= {}
  return store[SLOT]
}

const log = (event: string, data: Record<string, unknown> = {}): void => {
  // Structured server log (no request payloads).
  // eslint-disable-next-line no-console
  console.info(JSON.stringify({ scope: 'realtime', event, pid: process.pid, ...data }))
}

const pathOf = (req: IncomingMessage): string => {
  try {
    return new URL(req.url ?? '/', 'http://local').pathname
  } catch {
    return ''
  }
}

/**
 * True when `origin` is the origin the request was addressed to (`host`
 * header). With `ignorePort` only the hostname is compared (standalone hub:
 * the page and the socket live on different ports of the same host).
 */
export const originMatchesHost = (origin: string | null | undefined, host: string | null | undefined, ignorePort = false): boolean => {
  if (!origin || !host) {return false}
  try {
    const from = new URL(origin)
    const to = new URL(`${from.protocol}//${host}`)
    return ignorePort ? from.hostname === to.hostname : from.host === to.host
  } catch {
    return false
  }
}

function createHub(endpoint: () => RealtimeEndpoint, closeServer?: () => Promise<void>): RealtimeHub {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  wss.on('error', (error) => log('error', { message: error.message }))
  wss.on('connection', (ws) => {
    ws.on('error', () => ws.terminate())
    // Status handshake consumed by useDevServerStatus.
    ws.send(JSON.stringify({ active: true }))
  })

  return {
    get endpoint() { return endpoint() },
    broadcast: (data) => {
      let sent = 0
      for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(data)
          sent++
        }
      }
      return sent
    },
    handleUpgrade: (req, socket, head) => {
      if (pathOf(req) !== REALTIME_PATH) {return false}
      // Browsers always send Origin on WebSocket handshakes: refuse other sites
      // (a remote page opened on the POS must not subscribe to local events).
      const origin = req.headers.origin
      if (origin !== undefined && !originMatchesHost(origin, req.headers.host, !endpoint().sameOrigin)) {
        log('upgrade_rejected', { reason: 'origin' })
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        return true
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
      return true
    },
    close: async () => {
      for (const client of wss.clients) {client.terminate()}
      await new Promise<void>((resolve) => wss.close(() => resolve()))
      await closeServer?.()
    }
  }
}

/** Desktop shell: serve the hub from an existing HTTP server (same origin as the page). */
export function attachRealtimeHub(
  server: Server,
  handleOtherUpgrade?: RealtimeHub['handleUpgrade']
): RealtimeHub {
  const current = slot()
  if (current.hub) {return current.hub}
  const hub = createHub(() => {
    const address = server.address() as AddressInfo | null
    return { port: address?.port ?? 0, path: REALTIME_PATH, sameOrigin: true }
  })
  server.on('upgrade', (req, socket, head) => {
    if (!hub.handleUpgrade(req, socket, head) && !handleOtherUpgrade?.(req, socket, head)) {socket.destroy()}
  })
  current.hub = hub
  log('attached')
  return hub
}

const standaloneHost = (env: NodeJS.ProcessEnv): string | undefined =>
  env.POS_REALTIME_HOST || (env.NODE_ENV === 'production' ? '127.0.0.1' : undefined)

async function startStandalone(env: NodeJS.ProcessEnv): Promise<RealtimeHub> {
  const server = createServer((_req, res) => { res.writeHead(426).end() })
  server.on('clientError', (_error, socket) => socket.destroy())
  const hub = createHub(
    () => ({ port: (server.address() as AddressInfo).port, path: REALTIME_PATH, sameOrigin: false }),
    () => new Promise<void>((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
  )
  server.on('upgrade', (req, socket, head) => {
    if (!hub.handleUpgrade(req, socket, head) && !handleOtherUpgrade?.(req, socket, head)) {socket.destroy()}
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, standaloneHost(env), () => {
      server.removeListener('error', reject)
      resolve()
    })
  })
  server.on('error', (error) => log('error', { message: error.message }))
  log('listening', { port: hub.endpoint.port, host: standaloneHost(env) ?? 'all' })
  return hub
}

/** Returns the process hub, starting a standalone one at most once. */
export function ensureRealtimeHub(env: NodeJS.ProcessEnv = process.env): Promise<RealtimeHub> {
  const current = slot()
  if (current.hub) {return Promise.resolve(current.hub)}
  current.starting ??= startStandalone(env).then(
    (hub) => {
      current.hub = hub
      current.starting = undefined
      return hub
    },
    (error: unknown) => {
      current.starting = undefined
      log('start_failed', { message: error instanceof Error ? error.message : 'unknown' })
      throw error
    }
  )
  return current.starting
}

/** Closes and forgets the hub (shutdown, tests). */
export async function closeRealtimeHub(): Promise<void> {
  const current = slot()
  const hub = current.hub ?? (await current.starting?.catch(() => undefined))
  current.hub = undefined
  current.starting = undefined
  await hub?.close()
}
