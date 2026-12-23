import { cookies } from 'next/headers'

import {
 RELEASABLE_COOKIES, releaseCookieHeaders, safeReturnUrl 
} from '@/server/runtime/releaseCookies'

export const dynamic = 'force-dynamic'

/**
 * Reached through the development HTTPS gateway (see scripts/dev-https): rewrites the session
 * cookies without `Secure` and returns to the http page that asked for it. Disabled in
 * production builds and for requests that did not arrive over https.
 */
export async function GET (request: Request) {
  const hostname = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').replace(/:\d+$/, '')
  const overHttps = (request.headers.get('x-forwarded-proto') ?? '').split(',')[0].trim() === 'https'
  if (process.env.NODE_ENV === 'production' || !overHttps || hostname === '') {
    return new Response(null, { status: 404 })
  }
  const jar = await cookies()
  const names = RELEASABLE_COOKIES(process.env)
  const received: Record<string, string | undefined> = {}
  for (const name of names) {received[name] = jar.get(name)?.value}

  const back = safeReturnUrl(new URL(request.url).searchParams.get('back'), hostname)
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
  for (const header of releaseCookieHeaders(received, hostname, names)) {headers.append('Set-Cookie', header)}
  if (back === null) {return new Response(null, { status: 204, headers })}
  headers.set('Location', back)
  return new Response(null, { status: 302, headers })
}
