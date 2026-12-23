import { Cookies } from 'npm-pkg-hook'
import { ROUTES } from 'pkg-components'

import { isPublicPath } from '../../src/utils/publicRoutes'
import { SLIDING_SESSION_COOKIES } from '../../src/utils/session/sessionCookies'

/**
 * Rutas públicas donde mostramos el aviso de sesión expirada.
 */
export const SESSION_EXPIRED_ROUTES = new Set<string>([
  ROUTES.index,
  ROUTES.login
])

/**
 * True when the browser still holds traces of a session: an access token in memory or any session
 * cookie (the same cookies that let the middleware into the admin). Only a visitor with none of them
 * is anonymous. Checking `usuario` alone left a stale session (base reset, rotated secrets) on an
 * empty admin shell: every query 401, the refresh 401 (NO_TOKEN) and no logout (stage-6, Electron).
 */
export const hasSessionTraces = (
  accessToken: string | null | undefined,
  readCookie: (name: string) => string | undefined = name => Cookies.get(name)
): boolean => Boolean(accessToken) || SLIDING_SESSION_COOKIES().some(name => Boolean(readCookie(name)))

/**
 * A failed refresh ends the session (logout + /login?sessionExpired) on protected routes and on
 * the session-expired routes (/, /login). On any other public page (invitation, register,
 * password reset, /access...) the traces are residual cookies of an old install: they are only
 * cleared, so the visitor keeps the page (e.g. an employee opening an invitation link).
 */
export const shouldExpireSessionAt = (pathname: string): boolean =>
  SESSION_EXPIRED_ROUTES.has(pathname) || !isPublicPath(pathname)
