jest.mock('pkg-components', () => ({}))
jest.mock('npm-pkg-hook', () => ({}))

// eslint-disable-next-line import/first
import { activeLocks, formatRemaining } from './EmployeesPanel'

describe('bloqueos por reintentos en la lista de empleados', () => {
  it('formatea el tiempo restante', () => {
    expect(formatRemaining(20_000)).toBe('menos de 1 min')
    expect(formatRemaining(60_000)).toBe('1 min')
    expect(formatRemaining(42 * 60_000)).toBe('42 min')
    expect(formatRemaining(65 * 60_000)).toBe('1 h 5 min')
    expect(formatRemaining(120 * 60_000)).toBe('2 h')
  })

  it('solo cuenta los bloqueos que siguen vigentes', () => {
    const now = Date.parse('2026-12-02T10:00:00Z')
    const employee = {
      accessLocks: [
        { reason: 'PASSWORD_ATTEMPTS', retryAt: '2026-12-02T10:10:00Z' },
        { reason: 'RECOVERY_CODES', retryAt: '2026-12-02T09:59:00Z' }
      ]
    } as never
    expect(activeLocks(employee, now)).toEqual([{ reason: 'PASSWORD_ATTEMPTS', retryAt: '2026-12-02T10:10:00Z' }])
  })
})
