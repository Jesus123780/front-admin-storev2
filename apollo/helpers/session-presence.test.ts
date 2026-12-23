import { hasSessionTraces, shouldExpireSessionAt } from './session-presence'

jest.mock('npm-pkg-hook', () => ({ Cookies: { get: jest.fn() } }))

describe('hasSessionTraces', () => {
  const jar = (cookies: Record<string, string>) => (name: string): string | undefined => cookies[name]

  it('sin token ni cookies de sesión es un visitante anónimo', () => {
    expect(hasSessionTraces(null, jar({ pos_start_page: '/dashboard' }))).toBe(false)
  })

  it('una cookie de comercio o de sesión sin token es una sesión obsoleta que debe cerrarse', () => {
    expect(hasSessionTraces(null, jar({ merchant: 'store-1' }))).toBe(true)
    expect(hasSessionTraces(undefined, jar({ [process.env.NEXT_PUBLIC_SESSION_NAME || 'session_name']: 'x' }))).toBe(true)
    expect(hasSessionTraces(null, jar({ usuario: 'u-1' }))).toBe(true)
  })

  it('un token en memoria basta', () => {
    expect(hasSessionTraces('token', jar({}))).toBe(true)
  })
})

describe('shouldExpireSessionAt', () => {
  it('en rutas protegidas y en / y /login un refresh fallido cierra la sesión', () => {
    for (const path of ['/dashboard', '/products', '/merchant', '/', '/login']) {
      expect(shouldExpireSessionAt(path)).toBe(true)
    }
  })

  it('en las demás rutas públicas solo se limpian las cookies residuales (sin expirar ni redirigir)', () => {
    for (const path of ['/invitation/tok-1', '/register', '/forgot-password', '/reset-password/tok', '/access/tok', '/login/email', '/merchant/success']) {
      expect(shouldExpireSessionAt(path)).toBe(false)
    }
  })
})
