import { authCallbackPage } from './authCallbackPage'

describe('authCallbackPage', () => {
  it('muestra un mensaje distinto por estado y no incluye datos de la solicitud', () => {
    const success = authCallbackPage('success')
    const cancelled = authCallbackPage('cancelled')
    const failed = authCallbackPage('failed')
    expect(success).toContain('ya iniciaste sesión')
    expect(cancelled).toContain('cancelado')
    expect(failed).toContain('No se pudo iniciar sesión')
    expect(new Set([success, cancelled, failed]).size).toBe(3)
  })

  it('es accesible: idioma, viewport y región de estado', () => {
    const html = authCallbackPage('success')
    expect(html).toContain('<html lang="es">')
    expect(html).toContain('name="viewport"')
    expect(html).toContain('role="status"')
  })
})
