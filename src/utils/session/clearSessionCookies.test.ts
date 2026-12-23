import { clearSessionCookies, SLIDING_SESSION_COOKIES } from './sessionCookies'

jest.mock('npm-pkg-hook', () => ({ Cookies: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }))

describe('clearSessionCookies', () => {
  it('borra comercio, usuario y nombre de sesión y conserva las cookies ajenas a la sesión', () => {
    for (const name of SLIDING_SESSION_COOKIES()) { document.cookie = `${name}=stale; path=/` }
    document.cookie = 'pos_start_page=%2Fdashboard; path=/'
    clearSessionCookies()
    const left = document.cookie.split(';').map(c => c.trim().split('=')[0]).filter(Boolean)
    expect(left).toEqual(['pos_start_page'])
  })

  it('borra cada cookie en las tres variantes: host, dominio y dominio con punto (subdominios)', () => {
    const setter = jest.spyOn(Document.prototype, 'cookie', 'set')
    try {
      clearSessionCookies()
      const writes = setter.mock.calls.map(([value]) => value)
      const host = globalThis.location.hostname
      for (const name of SLIDING_SESSION_COOKIES()) {
        for (const domain of ['', `; domain=${host}`, `; domain=.${host}`]) {
          expect(writes).toContain(`${name}=; Max-Age=0; path=/${domain}`)
        }
      }
    } finally {
      setter.mockRestore()
    }
  })
})
