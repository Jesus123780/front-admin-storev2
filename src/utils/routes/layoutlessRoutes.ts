import { ROUTES } from 'pkg-components'

const EXTRA_ROUTES = ['/verify-email', '/login/email', '/login/password', '/login/qr', '/handoff', '/pair', '/integrations/media/callback']

let cached: Set<string> | null = null

/** Pages rendered without the admin layout (built lazily from pkg-components ROUTES). */
const routesWithoutLayout = (): Set<string> => {
  if (cached) {return cached}
  const routes = (ROUTES ?? {}) as Record<string, string | undefined>
  cached = new Set(
    [
      routes.index,
      routes.login,
      routes.merchant,
      routes.register,
      routes['forgot-password'],
      routes['verify-email'],
      routes['reset-password'],
      routes.success,
      ...EXTRA_ROUTES
    ].filter((value): value is string => typeof value === 'string' && value.length > 0)
  )
  return cached
}

const PREFIXES_WITHOUT_LAYOUT = ['/invitation/', '/reset-password/', '/access/']

export const isWithoutLayout = (pathname: string | null | undefined): boolean => {
  if (!pathname) {return false}
  return routesWithoutLayout().has(pathname) ||
    PREFIXES_WITHOUT_LAYOUT.some(prefix => pathname.startsWith(prefix))
}

/** Pantalla del cliente: sin el menú del sistema, pero con la sesión y el tema de la caja (no es una página pública). */
const CUSTOMER_DISPLAY = '/customer-display'

export const hidesAdminLayout = (pathname: string | null | undefined): boolean =>
  pathname === CUSTOMER_DISPLAY || isWithoutLayout(pathname)
