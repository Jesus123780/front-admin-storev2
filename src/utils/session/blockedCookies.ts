'use client'

const GUARD = 'pos:cookie-recovery'
const PROBE = 'merchant'

/**
 * True when this http page cannot store its session because a `Secure` cookie with the same
 * name exists for the host (left by an https visit): the browser hides it from http and
 * refuses to replace it. Detected with a harmless probe, only while no session is visible.
 */
export const sessionCookiesBlocked = (): boolean => {
  if (typeof window === 'undefined' || window.location.protocol !== 'http:') {return false}
  if (new RegExp(`(?:^|; )${PROBE}=`).test(document.cookie)) {return false}
  const host = window.location.hostname
  const domain = host !== 'localhost' ? `; domain=${host}` : ''
  document.cookie = `${PROBE}=__probe; path=/${domain}; SameSite=Lax`
  const stored = new RegExp(`(?:^|; )${PROBE}=__probe`).test(document.cookie)
  if (stored) {document.cookie = `${PROBE}=; Max-Age=0; path=/${domain}`}
  return !stored
}

/**
 * Sends the browser once through the https address of this host so those cookies are rewritten
 * without `Secure`, and back to this page. One attempt per tab; without an https address
 * nothing happens (the only cure then is clearing the site data).
 * @returns `ok` (nothing to do), `recovering` (navigation started) or `blocked` (cannot be fixed from here).
 */
export const recoverBlockedSessionCookies = async (): Promise<'ok' | 'recovering' | 'blocked'> => {
  if (!sessionCookiesBlocked()) {return 'ok'}
  try {
    if (window.sessionStorage.getItem(GUARD) === '1') {return 'blocked'}
    window.sessionStorage.setItem(GUARD, '1')
    const response = await fetch('/api/runtime/secure-origin', { cache: 'no-store', credentials: 'same-origin' })
    const body = response.ok ? await response.json() as { origin?: unknown } : null
    const origin = typeof body?.origin === 'string' && /^https:\/\//.test(body.origin) ? body.origin : null
    if (origin === null) {return 'blocked'}
    window.location.replace(`${origin}/api/runtime/release-cookies?back=${encodeURIComponent(window.location.href)}`)
    return 'recovering'
  } catch {
    return 'blocked'
  }
}
