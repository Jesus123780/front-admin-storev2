import {
  queueSessionNotice, sessionToast, takeSessionNotice
} from './sessionNotice'

describe('avisos de sesión', () => {
  beforeEach(() => sessionStorage.clear())

  it('consume el aviso al entrar y descarta expiraciones anteriores', () => {
    sessionStorage.setItem('app.session.expired', 'true')
    sessionStorage.setItem('app.session.logout-handled', 'true')
    sessionStorage.setItem('app.access.revoked', 'anterior')
    queueSessionNotice('login')
    expect(takeSessionNotice()).toBe('login')
    expect(takeSessionNotice()).toBeNull()
    expect(sessionStorage.length).toBe(0)
  })

  it('no repite un aviso viejo ni acepta mensajes arbitrarios', () => {
    sessionStorage.setItem('app.session.notice', JSON.stringify({ event: 'logout', at: Date.now() - 61_000 }))
    expect(takeSessionNotice()).toBeNull()
    sessionStorage.setItem('app.session.notice', 'malformed')
    expect(takeSessionNotice()).toBeNull()
    expect(sessionStorage.length).toBe(0)
  })

  it('distingue la pestaña actual de las otras pestañas', () => {
    queueSessionNotice('logout')
    expect(takeSessionNotice()).toBe('logout')
    expect(sessionToast('logout').title).toBe('Sesión cerrada')
    expect(sessionToast('logout', true).title).toContain('otra pestaña')
    expect(sessionToast('login', true).title).toContain('otra pestaña')
  })
})
