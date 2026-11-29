import { type NextRequest, NextResponse } from 'next/server'

const ROUTES_WITHOUT_LAYOUT = new Set([
  '/', 
  '/login', 
  '/register', 
  '/forgot-password', 
  '/reset-password', 
  '/verify-email',
  '/merchant/success',
  '/login/password',
  '/login/qr',
])

/** Public pages rendered without the admin layout (no session required). */
const PUBLIC_PREFIXES_WITHOUT_LAYOUT = ['/invitation/', '/reset-password/', '/access/']

const SECRET_URL_PREFIXES = ['/access/', '/reset-password/', '/invitation/']

export function middleware(request: NextRequest) {
  const merchant = request.cookies.get('merchant')
  const pathname = request.nextUrl.pathname
  const response = NextResponse.next()

  const hadSession = request.cookies.get('session') // Bandera si antes hubo sesión

  // Si no tiene sesión y está en /dashboard, redirigir a login
  if (!merchant && pathname.startsWith('/dashboard')) {
    const loginUrl = new URL('/login', request.url)
    if (hadSession) {loginUrl.searchParams.set('session', 'expired')} // Indicar que la sesión expiró
    return NextResponse.redirect(loginUrl)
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
