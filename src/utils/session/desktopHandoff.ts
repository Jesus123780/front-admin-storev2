import { getAccessToken } from '../../../apollo/helpers/session-token'
import { backendBaseUrl } from '../network/backendUrl'
import { DASHBOARD_PAGE, isKnownStartPage } from '../startPage'
import type { SessionResponseData } from './buildSessionCookies'

/** Custom scheme registered by the desktop app (see electron/src/services/desktopHandoff.ts). */
export const DESKTOP_PROTOCOL = 'pos-app'
export const HANDOFF_OFFERED_FLAG = 'pos:desktop-handoff-offered'

const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/

/** True inside the desktop shell (only the orchestrator publishes `lanEnabled`). */
export const isDesktopRuntime = (): boolean => {
  if (typeof window === 'undefined') {return false}
  const lanEnabled = window.__POS_RUNTIME__?.lanEnabled
  return lanEnabled !== undefined && lanEnabled !== null
}

export const buildDesktopLink = (code: string, to: string): string => {
  const params = new URLSearchParams({ code, to: isKnownStartPage(to) ? to : DASHBOARD_PAGE })
  return `${DESKTOP_PROTOCOL}://open?${params.toString()}`
}

/** Reads `#code=…&to=…`; the code never goes to the server (fragment). */
export const parseHandoffFragment = (hash: string): { code: string, to: string } | null => {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const code = params.get('code') ?? ''
  if (!CODE_PATTERN.test(code)) {return null}
  const to = params.get('to') ?? ''
  return { code, to: isKnownStartPage(to) ? to : DASHBOARD_PAGE }
}

interface ApiResponse<T> { success?: boolean, data?: T, error?: string, code?: string }

/** Asks the backend (current session) for a one-time code. Null when it cannot be issued. */
export const requestDesktopHandoff = async (idStore?: string | null): Promise<string | null> => {
  const base = backendBaseUrl()
  const token = getAccessToken()
  if (!base || !token) {return null}
  const response = await fetch(`${base}/api/auth/handoff`, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(idStore ? { idStore } : {})
  })
  const payload = await response.json().catch(() => null) as ApiResponse<{ code?: string }> | null
  const code = payload?.data?.code
  return response.ok && typeof code === 'string' && CODE_PATTERN.test(code) ? code : null
}

/** Exchanges the one-time code for a regular session (HttpOnly refresh cookie included). */
export const redeemDesktopHandoff = async (code: string): Promise<SessionResponseData> => {
  const base = backendBaseUrl()
  if (!base) {throw new Error('El servidor local no está disponible.')}
  const response = await fetch(`${base}/api/auth/handoff/redeem`, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code })
  })
  const payload = await response.json().catch(() => null) as ApiResponse<SessionResponseData> | null
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.error ?? 'No fue posible abrir la sesión en la aplicación.')
  }
  return payload.data
}
