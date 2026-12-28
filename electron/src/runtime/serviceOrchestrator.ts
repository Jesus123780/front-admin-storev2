import { randomBytes } from 'node:crypto'
import type { Server } from 'node:http'

import { REALTIME_PATH } from '../../../src/server/realtime/realtimeHub'
import { startLanGateway } from '../services/lanGateway'
import {
  type BackendHandle,
  type BackendStartError,
  type StartBackendOptions,
  startBackendProcess
} from '../services/startBackend'
import {
  type NextServerHandle,
  startNextJSServer,
  type StartNextOptions
} from '../services/startNextServer'
import { INSTANCE_ID, logEvent } from './log'
import { physicalLanReader, watchLanAddress } from './networkDiscovery'
import type { ServiceRegistry } from './serviceRegistry'


export interface RuntimeEndpoints {
  /** URL the desktop window loads. */
  frontendUrl: string
  /** Backend base URL for this machine (published to the page at runtime). */
  backendUrl: string
  /** URL other LAN devices open, when LAN access is enabled. */
  lanUrl: string | null
  /** https address of the same LAN gateway (live camera on phones); null when unavailable. */
  lanSecureUrl: string | null
  printManagerPort: number | null
}

export interface OrchestratorDeps {
  registry: ServiceRegistry
  nextDir: string
  backendExecutable: string
  /** Environment inherited by the backend. */
  baseEnv: NodeJS.ProcessEnv
  /** Environment of the in-process Next.js server (receives POS_BACKEND_URL). */
  runtimeEnv: NodeJS.ProcessEnv
  startLan?: typeof startLanGateway
  /** Certificate for the https side of the LAN gateway; absent or null = http only. */
  lanCertificate?: (address: string) => { key: string, cert: string } | null
  whatsapp?: {
    handleRequest: StartNextOptions['handleLocalRequest']
    backendEnv: (frontendPort: number) => Record<string, string>
  }
  startNext?: (options: StartNextOptions) => Promise<NextServerHandle>
  startBackend?: (options: StartBackendOptions) => Promise<BackendHandle>
  /** Receives every output line of the backend (local log file). */
  backendOutput?: StartBackendOptions['onOutput']
  /** The running backend went down and was not recovered (backendStartFailure() says why). Never called while stopping. */
  onBackendLost?: () => void
  /** Returns the hub: it is closed before the listener (upgraded sockets keep server.close() pending). */
  attachRealtime?: (server: Server) => { close: () => Promise<void> }
  lanAddress?: () => string | null
  watchLan?: typeof watchLanAddress
  onEndpointsChanged?: (endpoints: RuntimeEndpoints) => void
  /** Per reason (crash and network changes are counted separately). */
  restartPolicy?: { max: number; windowMs: number }
  /** Upper bound for stop(): quitting must finish even if a service hangs. */
  shutdownTimeoutMs?: number
}

/**
 * Starts, supervises and stops the local services in dependency order:
 * frontend listener → realtime hub (same listener) → backend (needs the
 * frontend origin for CORS/invitations) → publish endpoints to the page.
 */
export class ServiceOrchestrator {
  private next?: NextServerHandle
  private backend?: BackendHandle
  private stopping = false
  private restarting?: Promise<void>
  private readonly restarts = new Map<string, number[]>()
  private realtime?: { close: () => Promise<void> }
  private backendStart?: Promise<RuntimeEndpoints>
  private lastStartError?: BackendStartError
  private previousPorts?: ReturnType<ServiceRegistry['previousPorts']>
  private stopLanWatch?: () => void
  private lanEnabled: boolean
  private readonly host = '127.0.0.1'
  private readonly lanProxyKey = randomBytes(32).toString('hex')
  private lan?: Awaited<ReturnType<typeof startLanGateway>>
  private lanPort?: number
  private lanSecurePort?: number
  private lanAddressActive?: string
  private lanUpdate = Promise.resolve()
  private readonly readLan: () => string | null
  private retryLan?: ReturnType<typeof setTimeout>
  /** Aborted by stop(): cancels backend starts in progress and forbids new ones. */
  private readonly lifecycle = new AbortController()

  constructor(private readonly deps: OrchestratorDeps) {
    this.readLan = deps.lanAddress ?? physicalLanReader(deps.baseEnv, () => { void this.updateLan() })
    this.lanEnabled = deps.baseEnv.POS_LAN_ENABLED === '1'
    // Published to the page (/api/runtime/config.js) so LAN features can say they are off.
    deps.runtimeEnv.POS_LAN_ENABLED = this.lanEnabled ? '1' : '0'
    // Marks the page config as desktop-managed (no build-time fallback). Only
    // the orchestrator sets it, so a POS_LAN_ENABLED left in a developer .env
    // never turns dev/web into "desktop without backend".
    deps.runtimeEnv.POS_RUNTIME_MANAGED = '1'
  }

  /** Frontend, realtime and backend; resolves once the backend is ready (or failed). */
  async start(): Promise<RuntimeEndpoints> {
    await this.startFrontend()
    return this.startBackend({ notify: false })
  }

  /**
   * Frontend listener + realtime hub only, so the window can open right away.
   * Call startBackend() next (order frontend → backend is kept).
   */
  async startFrontend(): Promise<RuntimeEndpoints> {
    const { registry } = this.deps
    // Read once, before this instance overwrites the snapshot.
    const previous = registry.previousPorts()
    this.previousPorts = previous

    this.next = await (this.deps.startNext ?? startNextJSServer)({
      dir: this.deps.nextDir,
      host: this.host,
      handleLocalRequest: this.deps.whatsapp?.handleRequest,
      preferred: [previous.frontend]
    })
    const port = this.next.port
    registry.upsert({ id: 'frontend', protocol: 'http', host: this.host, port, internalUrl: `http://localhost:${port}`, status: 'ready', pid: process.pid })

    if (this.deps.attachRealtime) {
      this.realtime = this.deps.attachRealtime(this.next.server)
      registry.upsert({ id: 'realtime', protocol: 'ws', host: this.host, port, internalUrl: `ws://localhost:${port}${REALTIME_PATH}`, status: 'ready', pid: process.pid })
    }
    this.lanPort = previous.lan
    await this.updateLan()
    return this.endpoints()
  }

  /**
   * Backend (needs the frontend origin) + LAN watch. With `notify` (default)
   * onEndpointsChanged reports the result, so an already open window reloads
   * when the backend becomes available.
   */
  startBackend({ notify = true }: { notify?: boolean } = {}): Promise<RuntimeEndpoints> {
    this.backendStart ??= this.launchInitialBackend(notify)
    return this.backendStart
  }

  /** Why the last backend start failed (e.g. DB_LOCKED_CODE with its owner); undefined once running. */
  backendStartFailure(): BackendStartError | undefined {
    return this.backend ? undefined : this.lastStartError
  }

  /** Starts the backend again after a failed start (e.g. the user stopped the server holding the database). */
  retryBackend(): Promise<RuntimeEndpoints> {
    if (this.stopping || this.backend) {return Promise.resolve(this.endpoints())}
    const pending = this.backendStart
    this.backendStart = (async () => {
      await pending?.catch(() => undefined)
      await this.restarting
      // A concurrent start may have succeeded meanwhile: never launch a second backend.
      if (this.stopping || this.backend) {return this.endpoints()}
      return this.launchInitialBackend(true)
    })()
    return this.backendStart
  }

  private async launchInitialBackend(notify: boolean): Promise<RuntimeEndpoints> {
    const previous = this.previousPorts ?? this.deps.registry.previousPorts()
    try {
      await this.launchBackend(previous.backend, previous['print-manager'])
    } catch (error) {
      this.lastStartError = error as BackendStartError
      // The window stays open; the page gets backendUrl null and, on the
      // desktop, makes no backend requests (no fallback to the build-time
      // port, which could belong to another program). Logged by launchBackend.
      delete this.deps.runtimeEnv.POS_BACKEND_URL
    }
    if (this.stopping) {return this.endpoints()}

    if (notify) {this.deps.onEndpointsChanged?.(this.endpoints())}
    return this.endpoints()
  }

  endpoints(): RuntimeEndpoints {
    const frontendPort = this.next?.port ?? 0
    return {
      frontendUrl: `http://localhost:${frontendPort}`,
      backendUrl: this.backend ? `http://localhost:${this.backend.port}` : '',
      lanUrl: this.lan?.url ?? null,
      lanSecureUrl: this.lan?.secureUrl ?? null,
      printManagerPort: this.backend?.printManagerPort ?? null
    }
  }

  /** Always settles within shutdownTimeoutMs (default 15 s), even if a service hangs. */
  async stop(): Promise<void> {
    if (this.stopping) {return}
    this.stopping = true
    this.lifecycle.abort()
    this.stopLanWatch?.()
    clearTimeout(this.retryLan)
    logEvent('orchestrator', 'shutdown_started')
    let timer: NodeJS.Timeout | undefined
    const timedOut = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), this.deps.shutdownTimeoutMs ?? 15_000)
    })
    const result = await Promise.race([this.shutdown(), timedOut])
    clearTimeout(timer)
    logEvent('orchestrator', result === 'timeout' ? 'shutdown_timeout' : 'shutdown_completed')
  }

  private async shutdown(): Promise<void> {
    await this.lanUpdate
    await this.lan?.close()
    this.deps.registry.setStatus('lan', 'stopped')
    await this.backendStart?.catch(() => undefined)
    await this.restarting?.catch(() => undefined)
    const backend = this.backend
    this.backend = undefined
    await backend?.stop()
    this.deps.registry.setStatus('backend', 'stopped')
    this.deps.registry.setStatus('print-manager', 'stopped')
    // WebSocket clients first: server.close() never resolves while they are open.
    await this.realtime?.close()
    this.deps.registry.setStatus('realtime', 'stopped')
    await this.next?.close()
    this.deps.registry.setStatus('frontend', 'stopped')
  }

  async setLanEnabled(enabled: boolean): Promise<void> {
    this.lanEnabled = enabled
    this.deps.runtimeEnv.POS_LAN_ENABLED = enabled ? '1' : '0'
    await this.updateLan()
  }

  private updateLan(): Promise<void> {
    this.lanUpdate = this.lanUpdate.then(async () => {
      if (this.stopping || !this.next) {return}
      clearTimeout(this.retryLan)
      const read = this.readLan
      if (this.lanEnabled && !this.stopLanWatch) {
        this.stopLanWatch = (this.deps.watchLan ?? watchLanAddress)(
          () => { void this.updateLan() }, undefined, read
        )
      } else if (!this.lanEnabled) {
        this.stopLanWatch?.()
        this.stopLanWatch = undefined
      }
      const address = this.lanEnabled ? read() : null
      if (address && address === this.lanAddressActive) {return}
      if (!address && !this.lan) {return}

      const old = this.lan
      this.lan = undefined
      this.lanAddressActive = undefined
      this.deps.registry.setStatus('lan', this.lanEnabled ? 'unavailable' : 'stopped')
      await old?.close()
      if (address && this.lanEnabled && !this.stopping) {
        try {
          const gateway = await (this.deps.startLan ?? startLanGateway)({
            address, preferred: this.lanPort, frontendPort: this.next.port,
            backendPort: () => this.backend?.port, proxyKey: this.lanProxyKey,
            tls: this.lanTls(address), securePreferred: this.lanSecurePort
          })
          if (this.stopping || !this.lanEnabled) {
            await gateway.close()
            return
          }
          this.lan = gateway
          this.lanAddressActive = address
          this.lanPort = this.lan.port
          this.lanSecurePort = this.lan.securePort ?? this.lanSecurePort
          logEvent('network', 'lan_https', { available: Boolean(this.lan.secureUrl) })
          this.deps.registry.upsert({
            id: 'lan', protocol: 'http', host: address, port: this.lan.port,
            internalUrl: this.lan.url, status: 'ready', pid: process.pid
          })
        } catch (error) {
          logEvent('network', 'lan_bind_failed', { errno: (error as NodeJS.ErrnoException).code })
          this.retryLan = setTimeout(() => { void this.updateLan() }, 5_000)
          this.retryLan.unref()
        }
      }
      this.deps.onEndpointsChanged?.(this.endpoints())
    })
    return this.lanUpdate
  }

  /** A certificate failure only costs the https side: the LAN gateway still starts on http. */
  private lanTls(address: string): { key: string, cert: string } | null {
    try {
      return this.deps.lanCertificate?.(address) ?? null
    } catch {
      return null
    }
  }

  private backendEnv(port: number | undefined, printPort: number | undefined | null): NodeJS.ProcessEnv {
    const frontendPort = this.next?.port ?? 0
    const origins = [`http://localhost:${frontendPort}`, `http://127.0.0.1:${frontendPort}`]
    return {
      ...this.deps.baseEnv,
      ...this.deps.whatsapp?.backendEnv(frontendPort),
      PORT: String(port ?? 0),
      PRINT_MANAGER_PORT: String(printPort ?? 0),
      POS_ORCHESTRATED: '1',
      POS_INSTANCE_ID: INSTANCE_ID,
      POS_BIND_HOST: this.host,
      POS_ALLOWED_ORIGINS: origins.join(','),
      POS_PUBLIC_ORIGIN: `http://localhost:${frontendPort}`,
      POS_SERVICES_FILE: this.deps.registry.file,
      POS_LAN_PROXY_KEY: this.lanProxyKey
    }
  }

  /** Preferred (last) port first; only "port in use" retries once on an OS-assigned port. */
  private async launchBackend(preferredPort?: number, printPort?: number | null): Promise<void> {
    const { registry } = this.deps
    const attempts = preferredPort ? [preferredPort, 0] : [0]
    let lastError: unknown
    for (const port of attempts) {
      // No process may start once shutdown began.
      if (this.lifecycle.signal.aborted) {throw new Error('El orquestador se está deteniendo')}
      try {
        registry.upsert({ id: 'backend', protocol: 'http', host: this.host, port, internalUrl: '', status: 'starting', pid: 0 })
        const handle = await (this.deps.startBackend ?? startBackendProcess)({
          executable: this.deps.backendExecutable,
          env: this.backendEnv(port, port === 0 ? 0 : printPort),
          onOutput: this.deps.backendOutput,
          signal: this.lifecycle.signal
        })
        this.backend = handle
        this.lastStartError = undefined
        const backendUrl = `http://localhost:${handle.port}`
        this.deps.runtimeEnv.POS_BACKEND_URL = backendUrl
        registry.upsert({ id: 'backend', protocol: 'http', host: this.host, port: handle.port, internalUrl: backendUrl, status: 'ready', pid: handle.pid })
        if (handle.printManagerPort) {
          registry.upsert({ id: 'print-manager', protocol: 'http', host: '127.0.0.1', port: handle.printManagerPort, internalUrl: `http://127.0.0.1:${handle.printManagerPort}`, status: 'ready', pid: handle.pid })
        }
        void handle.exited.then(() => this.onBackendExit(handle))
        return
      } catch (error) {
        lastError = error
        const code = (error as NodeJS.ErrnoException).code
        logEvent('backend', 'start_failed', { requestedPort: port, errno: code, message: error instanceof Error ? error.message : 'unknown' })
        // Any other failure (missing binary, DB error, READY timeout) would fail again.
        if (code !== 'EADDRINUSE') {break}
      }
    }
    registry.setStatus('backend', 'unavailable')
    logEvent('backend', 'backend_unavailable', { reason: 'start_failed' })
    throw lastError
  }

  private onBackendExit(handle: BackendHandle): void {
    if (this.stopping || handle !== this.backend) {return}
    this.deps.registry.setStatus('backend', 'unavailable')
    this.deps.registry.setStatus('print-manager', 'unavailable')
    void this.restartBackend('crash')
  }

  /** Bounded restarts (no infinite loop); concurrent requests share one restart. */
  restartBackend(reason: string): Promise<void> {
    if (this.stopping) {return Promise.resolve()}
    this.restarting ??= (async (): Promise<boolean> => {
      const policy = this.deps.restartPolicy ?? { max: 3, windowMs: 5 * 60_000 }
      const now = Date.now()
      const recent = (this.restarts.get(reason) ?? []).filter((time) => now - time < policy.windowMs)
      this.restarts.set(reason, recent)
      if (recent.length >= policy.max) {
        logEvent('backend', 'restart_limit_reached', { reason, restarts: recent.length })
        if (reason === 'crash') {
          // The process is gone: stop publishing its URL and tell the window.
          this.backend = undefined
          this.lastStartError = new Error('El servidor local se cerró varias veces seguidas')
          delete this.deps.runtimeEnv.POS_BACKEND_URL
          logEvent('backend', 'backend_unavailable', { reason: 'restart_limit_reached' })
          this.deps.onEndpointsChanged?.(this.endpoints())
        }
        return reason === 'crash'
      }
      recent.push(now)
      logEvent('backend', 'restart', { reason })
      const previous = this.backend
      this.backend = undefined
      await previous?.stop()
      try {
        await this.launchBackend(previous?.port, previous?.printManagerPort)
      } catch (error) {
        this.lastStartError = error as BackendStartError
        // Logged by launchBackend; endpoints now carry backendUrl ''.
        delete this.deps.runtimeEnv.POS_BACKEND_URL
      }
      this.deps.onEndpointsChanged?.(this.endpoints())
      return !this.backend
    })().finally(() => { this.restarting = undefined }).then((lost) => {
      if (lost && !this.stopping) {this.deps.onBackendLost?.()}
    })
    return this.restarting
  }
}
