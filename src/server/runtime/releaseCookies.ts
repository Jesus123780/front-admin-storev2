/**
 * Development HTTPS gateway only. Session cookies that an earlier build wrote with `Secure`
 * over https are invisible to (and cannot be replaced from) the http address of the same
 * host: the app then bounces between /dashboard and /login. Only an https response may
 * rewrite them, so the http page sends the browser here once and comes straight back.
 */
export const RELEASABLE_COOKIES = (env: NodeJS.ProcessEnv): string[] => [
  'restaurant', 'merchant', 'usuario', env.NEXT_PUBLIC_SESSION_NAME || 'session_name', 'session'
]

const WEEK_SECONDS = 7 * 24 * 60 * 60
const COOKIE_VALUE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/

/**
 * `Set-Cookie` headers that rewrite the given cookies without `Secure`.
 * @param cookies - Name → raw value as received in the request.
 * @param hostname - Host the cookies belong to.
 * @param names - Cookies allowed to be rewritten.
 */
export const releaseCookieHeaders = (cookies: Record<string, string | undefined>, hostname: string, names: string[]): string[] => {
  const headers: string[] = []
  for (const name of names) {
    const value = cookies[name]
    if (value === undefined || value === '' || !COOKIE_VALUE.test(value)) {continue}
    headers.push(`${name}=${value}; Path=/; Domain=${hostname}; Max-Age=${WEEK_SECONDS}; SameSite=Lax`)
  }
  return headers
}

/**
 * Where to send the browser afterwards: only back to the plain-http address of this same host.
 * @param back - Requested return URL.
 * @param hostname - Host of the current request.
 * @returns A safe absolute http URL, or null.
 */
export const safeReturnUrl = (back: string | null, hostname: string): string | null => {
  if (!back) {return null}
  try {
    const url = new URL(back)
    return url.protocol === 'http:' && url.hostname === hostname && !url.username && !url.password ? url.toString() : null
  } catch {
    return null
  }
}
