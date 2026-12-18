import { type NextRequest, NextResponse } from 'next/server'

import {
  DASHBOARD_PAGE,
  START_PAGE_COOKIE,
  START_PAGE_DONE_COOKIE,
  startPageFromCookie
} from './utils/startPage'

const ROUTES_WITHOUT_LAYOUT = new Set([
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
])

/** Public pages rendered without the admin layout (no session required). */
const PUBLIC_PREFIXES_WITHOUT_LAYOUT = ['/invitation/', '/reset-password/', '/access/']

const SECRET_URL_PREFIXES = ['/access/', '/reset-password/', '/invitation/', '/handoff']

export function middleware(request: NextRequest) {
  const merchant = request.cookies.get('merchant')
  const pathname = request.nextUrl.pathname
  const response = NextResponse.next()

  const hadSession = request.cookies.get('session') // Bandera si antes hubo sesión

  // Si no tiene sesión y está en /dashboard, redirigir a login
  if (!merchant && pathname.startsWith('/dashboard')) {
    const loginUrl = new URL('/login', request.url)
    if (hadSession) {loginUrl.searchParams.set('sessionExpired', 'true')} // Indicar que la sesión expiró
    return NextResponse.redirect(loginUrl)
  }

  // Página de inicio personal: la decide el servidor en el primer aterrizaje de la sesión
  // (sin render previo del dashboard). El permiso del destino lo valida su AccessGuard.
  if (merchant && pathname === DASHBOARD_PAGE && !request.cookies.get(START_PAGE_DONE_COOKIE)) {
    const startPage = startPageFromCookie(request.cookies.get(START_PAGE_COOKIE)?.value)
    if (startPage && startPage !== DASHBOARD_PAGE) {
      const redirect = NextResponse.redirect(new URL(startPage, request.url))
      redirect.cookies.set(START_PAGE_DONE_COOKIE, '1', { path: '/', sameSite: 'lax' })
      return redirect
    }
  }

  // Si la ruta no usa layout, añadir el header
  if (
    ROUTES_WITHOUT_LAYOUT.has(pathname) ||
    PUBLIC_PREFIXES_WITHOUT_LAYOUT.some(prefix => pathname.startsWith(prefix))
  ) {
    response.headers.set('x-no-layout', 'true')
  }

  // Pages whose URL carries a one-time token: never leak it through the
  // Referer header nor keep it in shared caches.
  if (SECRET_URL_PREFIXES.some(prefix => pathname.startsWith(prefix))) {
    response.headers.set('Referrer-Policy', 'no-referrer')
    response.headers.set('Cache-Control', 'no-store')
  }

  return response
}

// Aplica el middleware a todas las rutas necesarias
export const config = {
  matcher: ['/:path*']
}
