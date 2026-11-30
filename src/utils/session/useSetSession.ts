'use client'

import { Cookies } from 'npm-pkg-hook'

import { cookieSecurity } from './cookieSecurity'

/** Session cookies last as long as a work shift; the backend still validates every request. */
const COOKIE_HOURS = 8

/**
 * Drop-in replacement of `useSetSession` from npm-pkg-hook (same API:
 * `const [handleSession] = useSetSession()`), with HTTPS-only cookies decided
 * by how the app is served (see cookieSecurity) instead of NODE_ENV, so it
 * works on closed POS deployments over http://.
 */
export const useSetSession = () => {
  const handleSession = async (props: { cookies: Array<{ name: string, value: string, domain?: string }> }): Promise<void> => {
    const { cookies } = props
    if (!Array.isArray(cookies)) {
      throw new TypeError('Las cookies deben ser un array.')
    }

    const hostname = typeof window === 'undefined' ? undefined : window.location.hostname
    // No explicit domain on localhost: browsers reject Domain=localhost.
    const domain = hostname && hostname !== 'localhost' ? hostname : undefined
    const { secure, sameSite } = cookieSecurity()
    const expires = new Date(Date.now() + COOKIE_HOURS * 60 * 60 * 1000)

    try {
      for (const { name, value, domain: incomingDomain } of cookies) {
        if (!value) {continue}
        Cookies.set(name, value, { domain: incomingDomain || domain, path: '/', secure, sameSite, expires })
      }
    } catch (error) {
      throw new Error('Error al guardar las cookies.', { cause: error })
    }
  }

  return [handleSession] as const
}
