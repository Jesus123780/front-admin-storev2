'use client'

import { Cookies } from 'npm-pkg-hook'

import { cookieSecurity } from './cookieSecurity'

/**
 * Single place that decides how the (JS-readable) session cookies are written.
 *
 * Every writer — login (useSetSession), the access-token mirror written after
 * each refresh, and the sliding renewal — uses the same domain/path/flags, so
 * there is exactly one cookie per name and logout (which removes them with
 * the same domain) really clears them all.
 *
 * Lifetime follows the backend refresh session (sliding, 7 days by default)
 * instead of a fixed work shift: the cookies are only identifiers, the HttpOnly
 * refresh cookie is what actually keeps the session alive and the backend
 * validates every request.
 */

/** Fallback lifetime when the backend did not send `refreshExpiresInSeconds`. */
export const DEFAULT_SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

/** Cookies renewed on every successful refresh (sliding session). */
export const SLIDING_SESSION_COOKIES = (): string[] => [
  'restaurant',
  'merchant',
  'usuario',
  process.env.NEXT_PUBLIC_SESSION_NAME || 'session_name'
]

const cookieDomain = (): string | undefined => {
  if (typeof window === 'undefined') {return undefined}
  const hostname = window.location.hostname
  // Browsers reject Domain=localhost: keep it host-only there.
  return hostname && hostname !== 'localhost' ? hostname : undefined
}

const validMaxAge = (seconds?: number): number =>
  Number.isFinite(seconds) && Number(seconds) > 0 ? Number(seconds) : DEFAULT_SESSION_MAX_AGE_SECONDS

export const sessionCookieOptions = (maxAgeSeconds?: number) => ({
  domain: cookieDomain(),
  path: '/',
  ...cookieSecurity(),
  expires: new Date(Date.now() + validMaxAge(maxAgeSeconds) * 1000)
})

/**
 * Writes one session cookie. A host-only duplicate left by older builds is
 * removed first, otherwise the browser keeps both and readers may pick the
 * stale one.
 */
export const writeSessionCookie = (name: string, value: string, maxAgeSeconds?: number, domain?: string): void => {
  const options = sessionCookieOptions(maxAgeSeconds)
  if (options.domain && !domain) {Cookies.remove(name, { path: '/' })}
  Cookies.set(name, value, { ...options, domain: domain || options.domain })
}

/** Clear store selection across the host-only and domain cookie variants. */
export const clearStoreCookies = (): void => {
  const host = window.location.hostname
  for (const name of ['restaurant', 'merchant']) {
    for (const domain of ['', `; domain=${host}`, `; domain=.${host}`]) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain}`
    }
  }
}

/**
 * Clears every JS-readable session cookie (store, user, session name) across the host-only and domain
 * variants. Used when a session ends without the server sign-out (expired or revoked): a surviving
 * `merchant` made the next sign-in (another user, or the same one after a database restore) query a
 * store it does not belong to and render an empty admin («No perteneces a este comercio»).
 */
export const clearSessionCookies = (): void => {
  const host = window.location.hostname
  for (const name of SLIDING_SESSION_COOKIES()) {
    for (const domain of ['', `; domain=${host}`, `; domain=.${host}`]) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain}`
    }
  }
}

/**
 * Rewrites the session cookies that an earlier visit left marked `secure` on a host that is
 * also served over http. Only a secure page can replace them, so it runs once when the app
 * loads over https with `cookieSecure: false`; elsewhere it does nothing.
 */
export const releaseSecureSessionCookies = (): void => {
  if (typeof window === 'undefined' || window.location.protocol !== 'https:') {return}
  if (cookieSecurity().secure) {return}
  for (const name of SLIDING_SESSION_COOKIES()) {
    const value = Cookies.get(name)
    if (value) {writeSessionCookie(name, value)}
  }
}

/** Extends the lifetime of the session cookies that exist (sliding session). */
export const extendSessionCookies = (maxAgeSeconds?: number): void => {
  for (const name of SLIDING_SESSION_COOKIES()) {
    const value = Cookies.get(name)
    if (value) {writeSessionCookie(name, value, maxAgeSeconds)}
  }
}
