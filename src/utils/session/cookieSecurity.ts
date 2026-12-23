/**
 * Decides whether session cookies must be HTTPS-only.
 *
 * Browsers DROP cookies marked `secure` when the site is opened over plain
 * `http://` (e.g. a closed POS at http://192.168.1.10:3000). Tying the flag to
 * NODE_ENV=production broke every login on HTTP deployments, so it follows
 * how the app is actually being served:
 *
 *  - NEXT_PUBLIC_COOKIE_SECURE=auto (default): secure only when the page was
 *    opened with https://
 *  - NEXT_PUBLIC_COOKIE_SECURE=true / false: force it.
 *
 * A runtime that serves the SAME host over both http and https (the development HTTPS
 * gateway next to `next dev`) publishes `cookieSecure: false`: a `secure` cookie written
 * over https can never be overwritten from http afterwards, so every http link to that
 * host (employee invitations, the plain dev URL) would be unable to store its session.
 *
 * `sameSite: 'none'` (cross-site API domains) is only valid with `secure`;
 * otherwise 'lax', which still works when front and API share the host
 * (different ports are the same site).
 */
export const cookieSecurity = (
  mode: string | undefined = process.env.NEXT_PUBLIC_COOKIE_SECURE,
  protocol: string | undefined = typeof window === 'undefined' ? undefined : window.location.protocol,
  runtimeSecure: boolean | undefined = typeof window === 'undefined'
    ? undefined
    : (window as Window & { __POS_RUNTIME__?: { cookieSecure?: boolean } }).__POS_RUNTIME__?.cookieSecure
): { secure: boolean, sameSite: 'none' | 'lax' } => {
  const value = String(mode ?? 'auto').trim().toLowerCase()
  const secure = value === 'true'
    ? true
    : value === 'false'
      ? false
      : runtimeSecure === false ? false : protocol === 'https:'
  return { secure, sameSite: secure ? 'none' : 'lax' }
}
