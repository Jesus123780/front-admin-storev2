'use client'

import { Cookies } from 'npm-pkg-hook'

import { resolveBackendUrl } from '../../src/utils/network/resolveBackendUrl'
import { extendSessionCookies, writeSessionCookie } from '../../src/utils/session/sessionCookies'

/**
 * Centralized access-token + refresh coordination (the ONLY refresh path).
 *
 * - The access token is mirrored in the `session` cookie, which is the source
 *   of truth shared by every tab; memory is only a fallback.
 * - The refresh token lives ONLY in an HttpOnly cookie set by the backend; it
 *   is never read here. `POST /api/auth/refresh` is sent with credentials.
 * - Single-flight per tab + a Web Lock across tabs: only one refresh runs per
 *   browser; the other tabs reuse the token it wrote.
 * - Outcomes: a token (ok), `null` (session really ended: 401) or a thrown
 *   SessionRefreshUnavailableError (network / 5xx: keep the session, retry).
 */

const SESSION_COOKIE = 'session'
const REFRESH_LOCK = 'venty:session-refresh'

/** Resolved per call: on the LAN the backend host follows the page host. */
const refreshEndpoint = (): string =>
  `${resolveBackendUrl(process.env.NEXT_PUBLIC_URL_BACK_SERVER)}/api/auth/refresh`

/**
 * Seconds before the access token's expiry at which we proactively refresh.
 * Refreshing a bit early avoids racing requests that would fail with
 * SESSION_EXPIRED.
 */
const PROACTIVE_SKEW_SECONDS = 60

/** In-memory access token for the current tab. */
let accessTokenInMemory: string | null = null

/** Single-flight guard: the in-flight refresh promise, if any. */
let inFlightRefresh: Promise<string | null> | null = null

interface RefreshResponse {
  success?: boolean
  code?: string
  data?: { token?: string, refreshExpiresInSeconds?: number }
}

/** The backend could not be reached or failed (5xx): the session may still be valid. */
export class SessionRefreshUnavailableError extends Error {
  constructor(message = 'Session refresh unavailable') {
    super(message)
    this.name = 'SessionRefreshUnavailableError'
  }
}

/**
 * Returns the current access token. The `session` cookie wins over memory so
 * a token rotated by another tab is picked up right away.
 */
export const getAccessToken = (): string | null => {
  try {
    const fromCookie = Cookies.get(SESSION_COOKIE)
    if (fromCookie) {
      accessTokenInMemory = fromCookie
      return fromCookie
    }
  } catch {
    // ignore cookie read errors
  }
  return accessTokenInMemory
}

/**
 * Persists a freshly obtained access token in memory and mirrors it into the
 * `session` cookie (same domain/flags as login, see sessionCookies).
 *
 * @param token - New access token.
 * @param maxAgeSeconds - Backend refresh lifetime (sliding session).
 */
export const setAccessToken = (token: string, maxAgeSeconds?: number): void => {
  accessTokenInMemory = token
  try {
    writeSessionCookie(SESSION_COOKIE, token, maxAgeSeconds)
  } catch {
    // ignore cookie write errors; in-memory token still works for this tab
  }
}

/**
 * Clears the in-memory access token. Cookie cleanup is handled by the logout
 * flow (useLogout) which also hits the backend logout endpoint.
 */
export const clearAccessToken = (): void => {
  accessTokenInMemory = null
}

/**
 * Decodes a JWT payload without verifying the signature (client-side read of
 * the `exp` claim only).
 */
const decodeExp = (token: string): number | null => {
  try {
    const [, payload] = token.split('.')
    if (!payload) { return null }
    const json = JSON.parse(
      globalThis.atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    )
    return typeof json?.exp === 'number' ? json.exp : null
  } catch {
    return null
  }
}

/**
 * Returns true when there is no access token, or when the current token is
 * within the proactive skew window of its expiry (or already expired).
 *
 * @returns Whether a proactive refresh should run.
 */
export const shouldProactivelyRefresh = (): boolean => {
  const token = getAccessToken()
  if (!token) { return false }
  return isExpiring(token)
}

const isExpiring = (token: string, skewSeconds = PROACTIVE_SKEW_SECONDS): boolean => {
  const exp = decodeExp(token)
  if (exp === null) { return true }
  return exp - Math.floor(Date.now() / 1000) <= skewSeconds
}

/** True when the current access token exists and is not about to expire. */
export const hasUsableAccessToken = (): boolean => {
  const token = getAccessToken()
  return Boolean(token) && !isExpiring(token as string, 5)
}

/**
 * base64url-encodes a JSON object (no padding) for building fake JWTs.
 */
const base64Url = (obj: Record<string, unknown>): string =>
  globalThis
    .btoa(JSON.stringify(obj))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

/**
 * 🧪 DEBUG ONLY — Forces the current access token to an already-expired JWT.
 *
 * Builds a well-formed JWT whose `exp` is in the past, preserving the current
 * token's payload (sub/email/name) when available. The signature is a
 * placeholder: the backend's expiry check (`getUserFromToken`) decodes and
 * detects the expired `exp` BEFORE verifying the signature, so this reliably
 * triggers a `SESSION_EXPIRED` and exercises the reactive refresh flow.
 *
 * Returns the fake expired token that was installed.
 */
export const forceExpiredAccessToken = (): string => {
  const current = getAccessToken()
  let basePayload: Record<string, unknown> = {}
  if (current) {
    try {
      const [, payload] = current.split('.')
      if (payload) {
        basePayload = JSON.parse(
          globalThis.atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
        )
      }
    } catch {
      // ignore: fall back to a minimal payload
    }
  }

  const nowSeconds = Math.floor(Date.now() / 1000)
  const header = { alg: 'HS256', typ: 'JWT' }
  const payload = {
    ...basePayload,
    type: 'access',
    iat: nowSeconds - 120,
    // Expired two minutes ago.
    exp: nowSeconds - 60
  }

  const fakeToken = `${base64Url(header)}.${base64Url(payload)}.debug_expired_signature`
  setAccessToken(fakeToken)
  return fakeToken
}

/** One network refresh (no locking). */
const requestRefresh = async (): Promise<string | null> => {
  let response: Response
  try {
    response = await fetch(refreshEndpoint(), {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' }
    })
  } catch {
    throw new SessionRefreshUnavailableError('Network error while refreshing the session')
  }

  // 401/403: the refresh token is missing, expired, revoked or reused.
  if (response.status === 401 || response.status === 403) { return null }
  if (!response.ok) {
    throw new SessionRefreshUnavailableError(`Refresh failed with status ${response.status}`)
  }

  const body = (await response.json().catch(() => null)) as RefreshResponse | null
  const newToken = body?.data?.token
  if (!body?.success || !newToken) { return null }

  const maxAge = body.data?.refreshExpiresInSeconds
  setAccessToken(newToken, maxAge)
  // Sliding session: identifiers live as long as the refresh session.
  try { extendSessionCookies(maxAge) } catch { /* best-effort */ }
  return newToken
}

/**
 * Runs the refresh holding a browser-wide lock. When the lock is obtained
 * after another tab already rotated the token, that token is reused instead
 * of replaying the (now rotated) refresh cookie.
 */
const refreshAcrossTabs = async (): Promise<string | null> => {
  const before = getAccessToken()
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  if (!locks?.request) { return requestRefresh() }

  return locks.request(REFRESH_LOCK, async () => {
    const current = getAccessToken()
    if (current && current !== before && !isExpiring(current)) { return current }
    return requestRefresh()
  })
}

/**
 * Refreshes the session using the HttpOnly refresh cookie.
 *
 * @returns The new access token, or null when the session really ended.
 * @throws SessionRefreshUnavailableError on network / server errors (the
 *   caller must NOT log the user out: retry later).
 */
export const refreshSession = async (): Promise<string | null> => {
  if (globalThis.window === undefined) { return null }

  // Reuse the in-flight refresh if one is already running (single-flight).
  if (inFlightRefresh) { return inFlightRefresh }

  inFlightRefresh = refreshAcrossTabs().finally(() => {
    inFlightRefresh = null
  })

  return inFlightRefresh
}
