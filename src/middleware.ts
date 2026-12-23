import { type NextRequest, NextResponse } from 'next/server'

import { isPublicPath } from './utils/publicRoutes'
import { lookupStartPage } from './server/session/startPageLookup'
import {
  DASHBOARD_PAGE,
  LEGACY_START_PAGE_COOKIE,
  START_PAGE_DONE_COOKIE
} from './utils/startPage'

const SECRET_URL_PREFIXES = ['/access/', '/reset-password/', '/invitation/', '/handoff', '/pair']

const unquote = (value: string | undefined): string => (value ?? '').replace(/^"+|"+$/g, '')

export async function middleware(request: NextRequest) {
  const merchant = request.cookies.get('merchant')
  const pathname = request.nextUrl.pathname
  const response = NextResponse.next()

  const hadSession = request.cookies.get('session') // Bandera si antes hubo sesión
  const startApplied = request.cookies.has(START_PAGE_DONE_COOKIE)

  // Si no tiene sesión y está en /dashboard, redirigir a login
  if (!merchant && pathname.startsWith('/dashboard')) {
    const loginUrl = new URL('/login', request.url)
    if (hadSession) {loginUrl.searchParams.set('sessionExpired', 'true')} // Indicar que la sesión expiró
    const redirect = NextResponse.redirect(loginUrl)
    if (startApplied) {redirect.cookies.delete(START_PAGE_DONE_COOKIE)}
    return redirect
  }

  // Sin sesión, la marca es de un ingreso anterior (sesión vencida sin pasar por /api/logout):
  // se borra para que el próximo ingreso aplique su página de inicio.
  if (!merchant && startApplied) {response.cookies.delete(START_PAGE_DONE_COOKIE)}

  // Página de inicio personal: se lee de la base de datos en el servidor en el primer
  // aterrizaje tras el ingreso (sin render previo del dashboard). El permiso del destino lo
  // valida su AccessGuard.
  if (merchant && pathname === DASHBOARD_PAGE && !startApplied) {
    const startPage = await lookupStartPage({
      token: request.cookies.get('session')?.value ?? '',
      restaurant: unquote(request.cookies.get('restaurant')?.value)
    })
    // null: no se pudo leer. No se marca: el cliente (AccessGuard) decide con la misma fuente.
    if (startPage !== null) {
      const target = startPage !== undefined && startPage !== DASHBOARD_PAGE
        ? NextResponse.redirect(new URL(startPage, request.url))
        : response
      target.cookies.set(START_PAGE_DONE_COOKIE, '1', { path: '/', sameSite: 'lax' })
      if (request.cookies.has(LEGACY_START_PAGE_COOKIE)) {target.cookies.delete(LEGACY_START_PAGE_COOKIE)}
      if (target !== response) {return target}
    }
  }

  // Si la ruta no usa layout, añadir el header
  if (isPublicPath(pathname)) {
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
