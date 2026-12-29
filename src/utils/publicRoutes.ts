/**
 * Public pages: rendered without the admin layout and reachable without a session.
 * Shared by the middleware (x-no-layout) and the client session checks (Auth, Apollo).
 * Edge-safe: no browser or Next server imports.
 */
export const ROUTES_WITHOUT_LAYOUT = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/merchant/success',
  '/login/email',
  '/login/password',
  '/login/qr',
  '/handoff',
  '/pair',
  '/customer-display',
  '/integrations/media/callback',
])

/** Public pages rendered without the admin layout (no session required). */
export const PUBLIC_PREFIXES_WITHOUT_LAYOUT = ['/invitation/', '/reset-password/', '/access/']

export const isPublicPath = (pathname: string): boolean =>
  ROUTES_WITHOUT_LAYOUT.has(pathname) ||
  PUBLIC_PREFIXES_WITHOUT_LAYOUT.some(prefix => pathname.startsWith(prefix))
