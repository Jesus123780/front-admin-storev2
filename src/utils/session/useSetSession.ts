'use client'

import { writeSessionCookie } from './sessionCookies'

/**
 * Drop-in replacement of `useSetSession` from npm-pkg-hook (same API:
 * `const [handleSession] = useSetSession()`). Cookie flags, domain and
 * lifetime come from sessionCookies, shared with the refresh flow.
 */
export const useSetSession = () => {
  const handleSession = async (props: {
    cookies: Array<{ name: string, value: string, domain?: string }>
    /** Backend refresh lifetime; defaults to the sliding session length. */
    maxAgeSeconds?: number
  }): Promise<void> => {
    const { cookies, maxAgeSeconds } = props
    if (!Array.isArray(cookies)) {
      throw new TypeError('Las cookies deben ser un array.')
    }

    try {
      for (const { name, value, domain } of cookies) {
        if (!value) {continue}
        writeSessionCookie(name, value, maxAgeSeconds, domain)
      }
    } catch (error) {
      throw new Error('Error al guardar las cookies.', { cause: error })
    }
  }

  return [handleSession] as const
}
