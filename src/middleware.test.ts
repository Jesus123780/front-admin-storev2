/** @jest-environment node */
import { NextRequest } from 'next/server'

import { middleware } from './middleware'
import { START_PAGE_COOKIE, START_PAGE_DONE_COOKIE } from './utils/startPage'

const request = (path: string, cookies: Record<string, string>) =>
  new NextRequest(`http://localhost:3000${path}`, {
    headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') }
  })

const START = encodeURIComponent('/products/products?all=true')

describe('middleware: página de inicio en el servidor', () => {
  it('redirige /dashboard a la página personal en el primer aterrizaje y marca la sesión', () => {
    const response = middleware(request('/dashboard', { merchant: 'store-1', [START_PAGE_COOKIE]: START }))
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('http://localhost:3000/products/products?all=true')
    expect(response.cookies.get(START_PAGE_DONE_COOKIE)?.value).toBe('1')
  })

  it('no vuelve a redirigir una vez aplicada en la sesión', () => {
    const response = middleware(request('/dashboard', { merchant: 'store-1', [START_PAGE_COOKIE]: START, [START_PAGE_DONE_COOKIE]: '1' }))
    expect(response.headers.get('location')).toBeNull()
  })

  it('ignora cookies con destinos no permitidos y la preferencia /dashboard', () => {
    for (const value of [encodeURIComponent('https://evil.test'), encodeURIComponent('/dashboard'), 'basura']) {
      const response = middleware(request('/dashboard', { merchant: 'store-1', [START_PAGE_COOKIE]: value }))
      expect(response.headers.get('location')).toBeNull()
    }
  })

  it('indica al login que muestre la expiración cuando queda la cookie de sesión', () => {
    const response = middleware(request('/dashboard', { session: 'previous' }))
    expect(response.headers.get('location')).toBe('http://localhost:3000/login?sessionExpired=true')
  })

  it('sin sesión de comercio sigue yendo a /login', () => {
    const response = middleware(request('/dashboard', { [START_PAGE_COOKIE]: START }))
    expect(response.headers.get('location')).toContain('/login')
  })
})
