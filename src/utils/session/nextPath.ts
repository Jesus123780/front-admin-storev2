/** Internal destinations allowed after login (no open redirects). */
const ALLOWED_NEXT = /^\/invitation\/[A-Za-z0-9_.%-]{1,220}$/

export const safeNextPath = (): string | null => {
  if (typeof window === 'undefined') {return null}
  const next = new URLSearchParams(window.location.search).get('next')
  return next && ALLOWED_NEXT.test(next) ? next : null
}

export const withNext = (path: string, next: string): string =>
  `${path}?next=${encodeURIComponent(next)}`

const DEAD_INVITATION_CODES = new Set(['INVITATION_INVALID', 'INVITATION_EXPIRED', 'INVITATION_ALREADY_USED'])

/** True when the server says the invitation link can no longer be used. */
export const isDeadInvitationCode = (code: unknown): boolean =>
  typeof code === 'string' && DEAD_INVITATION_CODES.has(code)

export const DEAD_INVITATION_MESSAGE =
  'Este enlace de invitación ya no sirve. Pide al comercio que te envíe una nueva; mientras tanto puedes iniciar sesión con tu cuenta.'

/** Drops `next` from the address so later attempts stop retrying a dead invitation. */
export const clearNextPath = (): void => {
  if (typeof window === 'undefined') {return}
  const url = new URL(window.location.href)
  if (!url.searchParams.has('next')) {return}
  url.searchParams.delete('next')
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
}
