import { isWithoutLayout } from './layoutlessRoutes'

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
})
