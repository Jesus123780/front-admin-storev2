const set = jest.fn()
jest.mock('npm-pkg-hook', () => ({ Cookies: { set: (...args: unknown[]) => set(...args) } }))

// eslint-disable-next-line import/first
import { cookieSecurity } from '../cookieSecurity'
// eslint-disable-next-line import/first
import { useSetSession } from '../useSetSession'

describe('cookieSecurity (POS por http)', () => {
  it('auto: solo-HTTPS únicamente si la página se abrió con https', () => {
    expect(cookieSecurity(undefined, 'http:')).toEqual({ secure: false, sameSite: 'lax' })
    expect(cookieSecurity('auto', 'https:')).toEqual({ secure: true, sameSite: 'none' })
  })

  it('se puede forzar con NEXT_PUBLIC_COOKIE_SECURE=true|false', () => {
    expect(cookieSecurity('true', 'http:')).toEqual({ secure: true, sameSite: 'none' })
    expect(cookieSecurity('FALSE', 'https:')).toEqual({ secure: false, sameSite: 'lax' })
  })

  it('un host servido también por http (cookieSecure: false) no marca solo-HTTPS aunque la página sea https', () => {
    expect(cookieSecurity('auto', 'https:', false)).toEqual({ secure: false, sameSite: 'lax' })
    expect(cookieSecurity(undefined, 'https:', undefined)).toEqual({ secure: true, sameSite: 'none' })
    // Forzarlo por entorno sigue mandando.
    expect(cookieSecurity('true', 'https:', false)).toEqual({ secure: true, sameSite: 'none' })
  })

  it('useSetSession guarda cookies NO solo-HTTPS al abrir el sistema por http (jsdom: http://localhost)', async () => {
    const [handleSession] = useSetSession()
    await handleSession({ cookies: [{ name: 'session', value: 'jwt' }, { name: 'vacia', value: '' }] })

    expect(set).toHaveBeenCalledTimes(1)
    expect(set).toHaveBeenCalledWith('session', 'jwt', expect.objectContaining({ secure: false, sameSite: 'lax', path: '/', domain: undefined }))
  })
})
