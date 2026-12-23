/** @jest-environment node */
import { NextRequest } from 'next/server'

import { middleware } from './middleware'
import { lookupStartPage } from './server/session/startPageLookup'
import { LEGACY_START_PAGE_COOKIE, START_PAGE_DONE_COOKIE } from './utils/startPage'

jest.mock('./server/session/startPageLookup', () => ({ lookupStartPage: jest.fn() }))

const lookup = lookupStartPage as jest.MockedFunction<typeof lookupStartPage>

const request = (path: string, cookies: Record<string, string>) =>
  new NextRequest(`http://localhost:3000${path}`, {
    headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') }
  })

const SESSION = { merchant: 'store-1', session: 'token-1', restaurant: '%22store-1%22' }

beforeEach(() => { lookup.mockReset() })

describe('middleware: página de inicio leída de la base de datos', () => {
  it('redirige /dashboard a la página guardada en el primer aterrizaje y marca el ingreso', async () => {
    lookup.mockResolvedValue('/products/products?all=true')
    const response = await middleware(request('/dashboard', SESSION))
    expect(lookup).toHaveBeenCalledWith({ token: 'token-1', restaurant: 'store-1' })
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('http://localhost:3000/products/products?all=true')
    expect(response.cookies.get(START_PAGE_DONE_COOKIE)?.value).toBe('1')
  })

  it('no consulta ni redirige una vez aplicada en el ingreso', async () => {
    const response = await middleware(request('/dashboard', { ...SESSION, [START_PAGE_DONE_COOKIE]: '1' }))
    expect(lookup).not.toHaveBeenCalled()
    expect(response.headers.get('location')).toBeNull()
  })

  it('preferencia /dashboard o sin guardar: se queda en el dashboard y marca el ingreso', async () => {
    for (const saved of ['/dashboard', undefined]) {
      lookup.mockResolvedValue(saved)
      const response = await middleware(request('/dashboard', SESSION))
      expect(response.headers.get('location')).toBeNull()
      expect(response.cookies.get(START_PAGE_DONE_COOKIE)?.value).toBe('1')
    }
  })

  it('si no se pudo leer, abre el dashboard sin marcar: el cliente decide con la misma fuente', async () => {
    lookup.mockResolvedValue(null)
    const response = await middleware(request('/dashboard', SESSION))
    expect(response.headers.get('location')).toBeNull()
    expect(response.cookies.get(START_PAGE_DONE_COOKIE)).toBeUndefined()
  })

  it('la copia antigua del navegador no decide el destino y se borra', async () => {
    lookup.mockResolvedValue('/dashboard')
    const response = await middleware(request('/dashboard', { ...SESSION, [LEGACY_START_PAGE_COOKIE]: '/sales' }))
    expect(response.headers.get('location')).toBeNull()
    expect(response.cookies.get(LEGACY_START_PAGE_COOKIE)?.value).toBe('')
  })

  it('solo aplica al aterrizaje en /dashboard', async () => {
    await middleware(request('/sales', SESSION))
    expect(lookup).not.toHaveBeenCalled()
  })

  it('sin sesión borra la marca de un ingreso anterior', async () => {
    const login = await middleware(request('/login', { [START_PAGE_DONE_COOKIE]: '1' }))
    expect(login.cookies.get(START_PAGE_DONE_COOKIE)?.value).toBe('')
    const expired = await middleware(request('/dashboard', { session: 'previous', [START_PAGE_DONE_COOKIE]: '1' }))
    expect(expired.cookies.get(START_PAGE_DONE_COOKIE)?.value).toBe('')
  })

  it('indica al login que muestre la expiración cuando queda la cookie de sesión', async () => {
    const response = await middleware(request('/dashboard', { session: 'previous' }))
    expect(response.headers.get('location')).toBe('http://localhost:3000/login?sessionExpired=true')
  })

  it('sin sesión de comercio sigue yendo a /login sin consultar', async () => {
    const response = await middleware(request('/dashboard', {}))
    expect(response.headers.get('location')).toContain('/login')
    expect(lookup).not.toHaveBeenCalled()
  })
})

describe('middleware: páginas públicas sin layout', () => {
  it('las rutas con token (invitación, acceso) se sirven sin layout del admin', async () => {
    for (const path of ['/invitation/tok-1', '/access/tok']) {
      expect((await middleware(request(path, {}))).headers.get('x-no-layout')).toBe('true')
    }
  })
})
