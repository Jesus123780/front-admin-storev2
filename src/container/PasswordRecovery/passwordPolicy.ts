export const MIN_LENGTH = 8
export const MAX_LENGTH = 128

export interface PasswordCheck {
  id: string
  label: string
  ok: boolean
}

/** Same rules the backend enforces (length) plus guidance. */
export const passwordChecks = (password: string, confirm: string): PasswordCheck[] => [
  { id: 'length', label: `Entre ${MIN_LENGTH} y ${MAX_LENGTH} caracteres`, ok: password.length >= MIN_LENGTH && password.length <= MAX_LENGTH },
  { id: 'mixed', label: 'Mayúsculas y minúsculas', ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
  { id: 'digit', label: 'Al menos un número o símbolo', ok: /[\d\W_]/.test(password) },
  { id: 'match', label: 'Las contraseñas coinciden', ok: password.length > 0 && password === confirm }
]

export type Strength = 0 | 1 | 2 | 3 | 4

export const passwordStrength = (password: string): Strength => {
  if (!password) {return 0}
  let score = 0
  if (password.length >= MIN_LENGTH) {score++}
  if (password.length >= 12) {score++}
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) {score++}
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) {score++}
  if (password.length < MIN_LENGTH) {score = Math.min(score, 1)}
  return Math.min(score, 4) as Strength
}

export const STRENGTH_LABEL: Record<Strength, string> = {
  0: '',
  1: 'Débil',
  2: 'Aceptable',
  3: 'Buena',
  4: 'Fuerte'
}

/** Required to submit: backend length rule + confirmation. */
export const isSubmittable = (password: string, confirm: string): boolean =>
  password.length >= MIN_LENGTH && password.length <= MAX_LENGTH && password === confirm
