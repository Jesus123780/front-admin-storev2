import { readRuntimeConfig } from '../../server/runtime/runtimeConfig'
import { resolveBackendUrl } from './resolveBackendUrl'

declare global {
  interface Window {
    __POS_RUNTIME__?: Readonly<{ backendUrl: string | null; lanEnabled?: boolean | null; lanClient?: boolean }>
  }
}

/**
 * Single source for the backend base URL (no trailing slash).
 *
 * 1. Runtime value published by the local server (/api/runtime/config.js):
 *    follows the OS-assigned backend port of the desktop app.
 * 2. Build-time NEXT_PUBLIC_URL_BACK_SERVER (web deployments, dev) — never
 *    on the desktop app: there '' means "backend unavailable".
 *
 * The host is swapped for the page host when the app is opened from another
 * LAN device, so `localhost` never points at the wrong machine.
 */
/**
 * Desktop app whose local backend is not running (failed start, e.g. another server holds the
 * database). Distinguishes "unavailable" from a misconfigured web build.
 */
export const isDesktopBackendUnavailable = (): boolean => {
  if (typeof window === 'undefined') {return false}
  const runtime = window.__POS_RUNTIME__
  const desktop = runtime?.lanEnabled !== undefined && runtime?.lanEnabled !== null
  return desktop && !runtime?.backendUrl
}

/**
 * Base of the backend WebSocket (cash streams, subscriptions). On the desktop app, or a LAN
 * client of it, the backend is the one the runtime publishes: a build-time
 * NEXT_PUBLIC_CASH_WS_URL would point at a fixed port that may belong to another program
 * (same rule as backendBaseUrl). Web/dev deployments may still point it elsewhere.
 */
export const cashSocketBaseUrl = (): string => {
  const runtime = typeof window === 'undefined' ? undefined : window.__POS_RUNTIME__
  const desktop = runtime?.lanEnabled !== undefined && runtime?.lanEnabled !== null
  if (runtime?.lanClient || desktop) {return backendBaseUrl()}
  return process.env.NEXT_PUBLIC_CASH_WS_URL || backendBaseUrl()
}

export const backendBaseUrl = (): string => {
  const runtime =
    typeof window === 'undefined'
      ? readRuntimeConfig(process.env)
      : window.__POS_RUNTIME__
  // Desktop app (only the orchestrator publishes lanEnabled): never fall back to the
  // build-time port, which may belong to another program. '' = unavailable.
  const desktop = runtime?.lanEnabled !== undefined && runtime?.lanEnabled !== null
  if (desktop && !runtime?.backendUrl) {return ''}
  return resolveBackendUrl(runtime?.backendUrl || process.env.NEXT_PUBLIC_URL_BACK_SERVER)
}
