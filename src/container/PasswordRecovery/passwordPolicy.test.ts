import {
 isSubmittable, passwordChecks, passwordStrength 
} from './passwordPolicy'

describe('passwordPolicy', () => {
  it('evalúa la fortaleza', () => {
    expect(passwordStrength('')).toBe(0)
    expect(passwordStrength('abc')).toBeLessThanOrEqual(1)
    expect(passwordStrength('Abcdefgh')).toBe(2)
    expect(passwordStrength('Abcdefgh12!x')).toBe(4)
  })

  it('valida en vivo y exige longitud y coincidencia para enviar', () => {
    expect(passwordChecks('Abcdefg1', 'Abcdefg1').every(check => check.ok)).toBe(true)
    expect(passwordChecks('abc', 'abd').find(check => check.id === 'match')?.ok).toBe(false)
    expect(isSubmittable('abcdefgh', 'abcdefgh')).toBe(true)
    expect(isSubmittable('abc', 'abc')).toBe(false)
    expect(isSubmittable('abcdefgh', 'abcdefgx')).toBe(false)
  })
})
