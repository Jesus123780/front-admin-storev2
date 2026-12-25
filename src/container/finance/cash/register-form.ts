import type { CashRegister } from 'npm-pkg-hook'

import { decimalToMinor, minorToDecimal } from './cash-format'

export interface RegisterForm {
  code: string
  name: string
  defaultFloat: string
  minimumFloat: string
  closingTolerance: string
  blindCountRequired: boolean
  active: boolean
}
export type RegisterField = 'code' | 'name' | 'defaultFloat' | 'minimumFloat' | 'closingTolerance'
export type RegisterErrors = Partial<Record<RegisterField, string>>

/** Límites del servidor (`saveRegister`). */
export const REGISTER_LIMITS = { code: 48, name: 120 } as const

export const EMPTY_REGISTER: RegisterForm = {
  code: '', name: '', defaultFloat: '150000.00', minimumFloat: '0.00', closingTolerance: '1000.00', blindCountRequired: true, active: true
}

export const registerToForm = (register: CashRegister): RegisterForm => ({
  code: register.code,
  name: register.name,
  defaultFloat: minorToDecimal(register.defaultFloatMinor),
  minimumFloat: minorToDecimal(register.minimumFloatMinor),
  closingTolerance: minorToDecimal(register.closingToleranceMinor),
  blindCountRequired: register.blindCountRequired,
  active: register.active
})

/** Compara importes por su valor: «150000» y «150000.00» son el mismo formulario. */
export const sameRegisterForm = (a: RegisterForm, b: RegisterForm): boolean => {
  const normal = (form: RegisterForm) => JSON.stringify([
    form.code.trim(), form.name.trim(), form.blindCountRequired, form.active,
    ...[form.defaultFloat, form.minimumFloat, form.closingTolerance].map(value => decimalToMinor(value)?.toString() ?? value)
  ])
  return normal(a) === normal(b)
}

/** Mismas reglas que aplica el servidor, para avisar antes de enviar. El servidor sigue decidiendo. */
export const validateRegister = (form: RegisterForm, registers: readonly CashRegister[], selfId?: string): RegisterErrors => {
  const errors: RegisterErrors = {}
  const code = form.code.trim(), name = form.name.trim()
  if (!name) {errors.name = 'Escribe un nombre para reconocer la caja.'}
  else if (name.length > REGISTER_LIMITS.name) {errors.name = `Usa máximo ${REGISTER_LIMITS.name} caracteres.`}
  const taken = registers.find(register => register.code === code && register.id !== selfId)
  if (!code) {errors.code = 'Escribe un código, por ejemplo CAJA-01.'}
  else if (code.length > REGISTER_LIMITS.code) {errors.code = `Usa máximo ${REGISTER_LIMITS.code} caracteres.`}
  else if (taken) {errors.code = `Ese código ya es de «${taken.name}». Usa otro.`}
  const amounts = { defaultFloat: decimalToMinor(form.defaultFloat), minimumFloat: decimalToMinor(form.minimumFloat), closingTolerance: decimalToMinor(form.closingTolerance) }
  for (const field of ['defaultFloat', 'minimumFloat', 'closingTolerance'] as const) {
    if (amounts[field] === null) {errors[field] = 'Escribe un importe de 0 o más, con máximo dos decimales.'}
  }
  if (amounts.defaultFloat !== null && amounts.minimumFloat !== null && amounts.minimumFloat > amounts.defaultFloat) {
    errors.minimumFloat = 'La base mínima no puede ser mayor que la base sugerida.'
  }
  return errors
}
