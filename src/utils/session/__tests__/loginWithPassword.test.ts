jest.mock('npm-pkg-hook', () => ({ fetchJson: jest.fn() }))

// eslint-disable-next-line import/first
import { loginErrorFrom } from '../loginWithPassword'

describe('loginErrorFrom', () => {
  it('401 con intentos restantes', () => {
    expect(loginErrorFrom(401, { attemptsLeft: 3 }).message).toBe('Correo o contraseña incorrectos. Te quedan 3 intentos antes del bloqueo.')
    expect(loginErrorFrom(401, { attemptsLeft: 1 }).message).toContain('Te queda 1 intento')
    expect(loginErrorFrom(401, { attemptsLeft: 0 }).message).toContain('Era tu último intento')
    expect(loginErrorFrom(401, {}).message).toBe('Correo o contraseña incorrectos.')
  })

  it('429 por cuenta: tiempo restante y salidas (Google, recuperar)', () => {
    const error = loginErrorFrom(429, { limit: 'login:email', retryAfterSeconds: 610 })
    expect(error.kind).toBe('LOCKED_ACCOUNT')
    expect(error.message).toContain('en 11 minutos')
    expect(error.message).toContain('Google')
  })

  it('429 por equipo', () => {
    const error = loginErrorFrom(429, { limit: 'login:ip', retryAfterSeconds: 30 })
    expect(error.kind).toBe('LOCKED_DEVICE')
    expect(error.message).toContain('desde este equipo')
    expect(error.message).toContain('1 minuto')
  })

  it('403 dispositivo no vinculado: no cuenta como contraseña incorrecta', () => {
    const error = loginErrorFrom(403, { code: 'DEVICE_NOT_PAIRED', error: 'Este dispositivo no está vinculado al comercio.' })
    expect(error.kind).toBe('DEVICE_NOT_PAIRED')
    expect(error.message).toBe('Este dispositivo no está vinculado al comercio.')
    expect(loginErrorFrom(403, { error: 'Otro' }).kind).toBe('OTHER')
  })
})
