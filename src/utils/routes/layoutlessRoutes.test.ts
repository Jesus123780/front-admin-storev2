import { hidesAdminLayout, isWithoutLayout } from './layoutlessRoutes'

describe('isWithoutLayout', () => {
  it('páginas públicas (tema claro forzado)', () => {
    for (const path of ['/login', '/login/email', '/login/password', '/login/qr', '/handoff', '/integrations/media/callback', '/invitation/x.y', '/reset-password/abc', '/access/abc']) {
      expect(isWithoutLayout(path)).toBe(true)
    }
  })

  it('páginas internas usan la preferencia del usuario', () => {
    expect(isWithoutLayout('/dashboard')).toBe(false)
    expect(isWithoutLayout('/management')).toBe(false)
    expect(isWithoutLayout(null)).toBe(false)
  })

  it('la pantalla del cliente no muestra el menú, pero no borra las preferencias de la caja', () => {
    expect(hidesAdminLayout('/customer-display')).toBe(true)
    expect(isWithoutLayout('/customer-display')).toBe(false)
    expect(hidesAdminLayout('/login')).toBe(true)
    expect(hidesAdminLayout('/dashboard')).toBe(false)
  })
})
