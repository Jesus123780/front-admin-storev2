/** Internal destinations allowed after login (no open redirects). */
const ALLOWED_NEXT = /^\/invitation\/[A-Za-z0-9_.%-]{1,220}$/

export const safeNextPath = (): string | null => {
  if (typeof window === 'undefined') {return null}
  const next = new URLSearchParams(window.location.search).get('next')
  return next && ALLOWED_NEXT.test(next) ? next : null
}

export const withNext = (path: string, next: string): string =>
  `${path}?next=${encodeURIComponent(next)}`
