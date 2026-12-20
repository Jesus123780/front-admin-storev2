import {
 mkdtempSync, readFileSync, statSync 
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { sessionSecrets } from './sessionSecrets'

const dir = () => mkdtempSync(join(tmpdir(), 'pos-secrets-'))
const INSTALL_A = 'a'.repeat(64)
const INSTALL_B = 'b'.repeat(64)

describe('secretos de sesión por instalación', () => {
  it('son estables para la misma instalación y distintos entre instalaciones', () => {
    const first = sessionSecrets(dir(), INSTALL_A, {})
    expect(sessionSecrets(dir(), INSTALL_A, {})).toEqual(first)
    expect(sessionSecrets(dir(), INSTALL_B, {}).JWT_SECRET).not.toBe(first.JWT_SECRET)
  })

  it('cada uso tiene su propia clave y todas cumplen la longitud mínima del backend (≥ 16)', () => {
    const s = sessionSecrets(dir(), INSTALL_A, {})
    expect(new Set([s.JWT_SECRET, s.JWT_REFRESH_SECRET, s.OTP_SECRET]).size).toBe(3)
    for (const value of Object.values(s)) {expect(value.length).toBeGreaterThanOrEqual(16)}
  })

  it('sin safeStorage: clave local aleatoria 0600 que persiste entre arranques', () => {
    const data = dir()
    const first = sessionSecrets(data, undefined, {})
    expect(sessionSecrets(data, undefined, {})).toEqual(first)
    expect(statSync(join(data, 'session-signing-key')).mode & 0o777).toBe(0o600)
    expect(readFileSync(join(data, 'session-signing-key'), 'utf8')).not.toContain(first.JWT_SECRET)
  })

  it('lo definido en el entorno prevalece (desarrollo y pruebas)', () => {
    expect(sessionSecrets(dir(), INSTALL_A, { JWT_SECRET: 'del-entorno-0123456789' }).JWT_SECRET).toBe('del-entorno-0123456789')
  })
})
