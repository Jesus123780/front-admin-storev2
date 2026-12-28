import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { logEvent } from '../runtime/log'

/** Must match front-back-server/src/shared/infrastructure/runtime/orchestration.ts */
export const READY_PREFIX = 'POS_READY '
/** Must match front-back-server/src/shared/infrastructure/runtime/orchestration.ts */
export const DB_LOCKED_PREFIX = 'POS_DB_LOCKED '
/** Must match front-back-server/src/shared/infrastructure/runtime/orchestration.ts */
export const STARTING_PREFIX = 'POS_STARTING '
/** Error code of a start that never confirmed readiness in time. */
export const START_TIMEOUT_CODE = 'POS_START_TIMEOUT'
/** Error code of a start refused because another live server holds the database. */
export const DB_LOCKED_CODE = 'POS_DB_LOCKED'

export interface DbLockOwner {
  pid: number
  startedAt: string | null
}

/** Start failure; `lockOwner` is set when the code is DB_LOCKED_CODE. */
export interface BackendStartError extends NodeJS.ErrnoException {
  lockOwner?: DbLockOwner
}

export interface BackendReady {
  pid: number
  host: string
  port: number
  graphqlPath: string
  printManagerPort: number | null
}

export interface BackendHandle extends BackendReady {
  /** Resolves with the exit code when the process ends (expected or not). */
  exited: Promise<number | null>
  stop: (timeoutMs?: number) => Promise<void>
}

export interface StartBackendOptions {
  executable: string
  env: NodeJS.ProcessEnv
  /** Longest silence allowed before READY: every POS_STARTING line restarts it. */
  readyTimeoutMs?: number
  /** Hard limit for the whole start, however much progress is reported. */
  maxStartMs?: number
  /** Receives every stdout/stderr line of the backend (local log file). */
  onOutput?: (line: string) => void
  spawnProcess?: typeof spawn
  /**
   * Cancels a start in progress (e.g. the app is quitting): the process is
   * stopped (stdin close, then SIGKILL) before the promise rejects.
   */
  signal?: AbortSignal
}

/** Rejection reason of a start cancelled through `signal`. */
export class BackendStartAbortedError extends Error {
  readonly code = 'ABORT_ERR'
  constructor () {
    super('Arranque del backend cancelado')
    this.name = 'BackendStartAbortedError'
  }
}

export const backendExecutable = (
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
  resourcesPath: string = process.resourcesPath,
  env: NodeJS.ProcessEnv = process.env
): string => {
  // Testing / support override (e.g. a wrapper that runs the backend from source).
  if (env.POS_BACKEND_EXECUTABLE) {return env.POS_BACKEND_EXECUTABLE}
  const name = (() => {
    if (platform === 'win32') {return 'front-back-server.exe'}
    if (platform === 'darwin' && arch === 'arm64') {return 'front-back-server-mac-arm64'}
    if (platform === 'darwin' && arch === 'x64') {return 'front-back-server-mac-x64'}
    throw new Error(`Plataforma no soportada: ${platform}/${arch}`)
  })()
  return join(resourcesPath, name)
}

const isPort = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 65536

export const parseReadyLine = (line: string): BackendReady | null => {
  if (!line.startsWith(READY_PREFIX)) {return null}
  try {
    const data = JSON.parse(line.slice(READY_PREFIX.length)) as Partial<BackendReady> & { service?: string }
    if (data.service !== 'backend' || !isPort(data.port) || typeof data.pid !== 'number') {return null}
    return {
      pid: data.pid,
      host: typeof data.host === 'string' ? data.host : '127.0.0.1',
      port: data.port,
      graphqlPath: typeof data.graphqlPath === 'string' ? data.graphqlPath : '/graphql',
      printManagerPort: isPort(data.printManagerPort) ? data.printManagerPort : null
    }
  } catch {
    return null
  }
}

export const parseDbLockedLine = (line: string): DbLockOwner | null => {
  if (!line.startsWith(DB_LOCKED_PREFIX)) {return null}
  try {
    const data = JSON.parse(line.slice(DB_LOCKED_PREFIX.length)) as { pid?: unknown, startedAt?: unknown }
    if (typeof data.pid !== 'number' || !Number.isInteger(data.pid) || data.pid <= 0) {return null}
    return { pid: data.pid, startedAt: typeof data.startedAt === 'string' ? data.startedAt : null }
  } catch {
    return null
  }
}

/** Phase the backend reports while it copies or migrates the database; null for any other line. */
export const parseStartingLine = (line: string): string | null => {
  if (!line.startsWith(STARTING_PREFIX)) {return null}
  try {
    const { phase } = JSON.parse(line.slice(STARTING_PREFIX.length)) as { phase?: unknown }
    return typeof phase === 'string' && /^[\p{L}\d _-]{1,40}$/u.test(phase) ? phase : null
  } catch {
    return null
  }
}

/** Plan and billing settings come only from the config inside the backend binary, never from this machine. */
export const withoutPlanEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  // Windows treats variable names as case-insensitive.
  Object.fromEntries(Object.entries(env).filter(([name]) => !/^POS_(LICENSING_MODE$|BILLING_)/i.test(name))) as NodeJS.ProcessEnv

/** Only error codes of backend diagnostics are surfaced (no payloads, no secrets). */
const DIAGNOSTIC = /\b(EADDRINUSE|EACCES|ECONNREFUSED|ENOENT|SQLITE_[A-Z]+)\b/

/**
 * Spawns the bundled backend and resolves once it prints its READY line, i.e.
 * once it is really listening (no fixed sleeps, no port polling).
 * stdin stays open: the backend exits by itself if this process dies.
 */
export function startBackendProcess(options: StartBackendOptions): Promise<BackendHandle> {
  const readyTimeoutMs = options.readyTimeoutMs ?? 120_000
  const startDeadline = Date.now() + (options.maxStartMs ?? 30 * 60_000)
  // Never spawn once shutdown started.
  if (options.signal?.aborted) {return Promise.reject(new BackendStartAbortedError())}
  const child: ChildProcessWithoutNullStreams = (options.spawnProcess ?? spawn)(options.executable, [], {
    env: options.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  })

  const exited = new Promise<number | null>((resolve) => {
    child.once('exit', (code, signal) => {
      logEvent('backend', 'process_exit', { code, signal, servicePid: child.pid })
      resolve(code)
    })
    child.once('error', (error) => {
      logEvent('backend', 'spawn_error', { message: error.message })
      resolve(null)
    })
  })

  let lastDiagnostic: string | undefined
  let lockOwner: DbLockOwner | undefined
  const stderr = createInterface({ input: child.stderr })
  // 'exit' can precede the last stderr lines: wait for the stream (bounded).
  const stderrDrained = new Promise<void>((resolve) => {
    stderr.once('close', resolve)
    void exited.then(() => setTimeout(resolve, 500).unref())
  })
  stderr.on('line', (line) => {
    options.onOutput?.(line)
    const owner = parseDbLockedLine(line)
    if (owner) {
      lockOwner = owner
      logEvent('backend', 'db_locked', { ownerPid: owner.pid, ownerStartedAt: owner.startedAt })
      return
    }
    const match = DIAGNOSTIC.exec(line)
    if (match) {
      lastDiagnostic = match[1]
      logEvent('backend', 'diagnostic', { errno: match[1] })
    }
  })
  // Keep stdout drained so the backend never blocks on a full pipe.
  const stdout = createInterface({ input: child.stdout })
  // The parent watchdog needs the pipe open; ignore EPIPE if the child dies first.
  child.stdin.on('error', () => undefined)

  const stop = async (timeoutMs = 5000): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) {return}
    // Closing stdin triggers the backend's graceful shutdown on every OS
    // (Windows has no real SIGTERM); a kill is the bounded fallback.
    child.stdin.end()
    let timer: NodeJS.Timeout | undefined
    const timedOut = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs) })
    const result = await Promise.race([exited, timedOut])
    if (timer) {clearTimeout(timer)}
    if (result === 'timeout') {
      logEvent('backend', 'stop_timeout', { servicePid: child.pid })
      child.kill('SIGKILL')
      await exited
    }
  }

  return new Promise<BackendHandle>((resolve, reject) => {
    let settled = false
    let phase: string | null = null
    let timeout: NodeJS.Timeout | undefined
    const settle = (): void => {
      settled = true
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort', onAbort)
    }
    const fail = (error: Error): void => {
      if (settled) {return}
      settle()
      void stop(2000)
      reject(error)
    }
    // Cancelled start: wait until the process is really gone, so the caller's
    // shutdown never leaves it running (graceful first, SIGKILL as fallback).
    const onAbort = (): void => {
      if (settled) {return}
      settle()
      logEvent('backend', 'start_aborted', { servicePid: child.pid })
      void stop().finally(() => reject(new BackendStartAbortedError()))
    }
    const expire = (): void => {
      logEvent('backend', 'start_timeout', { phase })
      const error: BackendStartError = new Error(phase
        ? `El servidor estaba preparando la base de datos (${phase}) y no terminó a tiempo`
        : 'El backend no confirmó disponibilidad a tiempo')
      error.code = START_TIMEOUT_CODE
      fail(error)
    }
    const armTimeout = (): void => {
      clearTimeout(timeout)
      timeout = setTimeout(expire, Math.max(0, Math.min(readyTimeoutMs, startDeadline - Date.now())))
    }
    armTimeout()
    options.signal?.addEventListener('abort', onAbort, { once: true })

    stdout.on('line', (line) => {
      options.onOutput?.(line)
      if (settled) {return}
      const starting = parseStartingLine(line)
      if (starting) {
        phase = starting
        armTimeout()
        return
      }
      const ready = parseReadyLine(line)
      if (!ready) {return}
      settle()
      resolve({ ...ready, exited, stop })
    })
    void Promise.all([exited, stderrDrained]).then(([code]) => {
      // Exposes e.g. EADDRINUSE so the caller retries on another port only when it helps.
      const error: BackendStartError = new Error(`El backend terminó antes de estar disponible (código ${code ?? 'n/a'})`)
      if (lockOwner) {
        error.code = DB_LOCKED_CODE
        error.lockOwner = lockOwner
      } else if (lastDiagnostic) {error.code = lastDiagnostic}
      fail(error)
    })
  })
}
