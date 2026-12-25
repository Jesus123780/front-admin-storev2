import type { CashRegister } from 'npm-pkg-hook'

import { describeCashError, describeQueryError } from './cash-operation-result'
import {
 EMPTY_REGISTER, registerToForm, sameRegisterForm, validateRegister 
} from './register-form'

const saved = { id: 'c1', code: 'CAJA-01', name: 'Barra', defaultFloatMinor: '15000000', minimumFloatMinor: '0', closingToleranceMinor: '100000', blindCountRequired: true, active: true } as CashRegister
const form = { ...EMPTY_REGISTER, name: 'Terraza', code: 'CAJA-02' }

it('acepta una configuración válida, con tildes y símbolos', () => {
  expect(validateRegister({ ...form, name: 'Caja Ñandú & «Té»' }, [saved])).toEqual({})
})
it('exige nombre y código, y respeta los límites del servidor', () => {
  expect(Object.keys(validateRegister(EMPTY_REGISTER, []))).toEqual(['name', 'code'])
  expect(validateRegister({ ...form, name: 'x'.repeat(121), code: 'x'.repeat(49) }, [])).toMatchObject({ name: expect.stringContaining('120'), code: expect.stringContaining('48') })
})
it('detecta el código repetido en otra caja, no en la propia', () => {
  expect(validateRegister({ ...form, code: ' CAJA-01 ' }, [saved]).code).toContain('Barra')
  expect(validateRegister(registerToForm(saved), [saved], 'c1')).toEqual({})
})
it('rechaza importes inválidos y una mínima mayor que la sugerida', () => {
  expect(validateRegister({ ...form, closingTolerance: '-5' }, []).closingTolerance).toBeDefined()
  expect(validateRegister({ ...form, defaultFloat: '' }, []).defaultFloat).toBeDefined()
  expect(validateRegister({ ...form, minimumFloat: '150000.01' }, []).minimumFloat).toContain('sugerida')
  expect(validateRegister({ ...form, minimumFloat: '150000' }, [])).toEqual({})
})
it('compara por valor: el formato del importe no cuenta como cambio', () => {
  expect(sameRegisterForm(registerToForm(saved), { ...registerToForm(saved), defaultFloat: '150000' })).toBe(true)
  expect(sameRegisterForm(registerToForm(saved), { ...registerToForm(saved), active: false })).toBe(false)
})
it('el código repetido es un rechazo conocido: permite corregir y reenviar', () => {
  expect(describeCashError({ graphQLErrors: [{ message: 'x', extensions: { code: 'REGISTER_CODE_TAKEN' } }] })).toMatchObject({ knownRejection: true })
})
it('sin conexión no muestra el error técnico', () => {
  expect(describeQueryError({ networkError: { message: 'Failed to fetch' } })).toMatch(/No hay conexión/)
  expect(describeQueryError(new Error('Sesión de otro operador'))).toBe('Sesión de otro operador')
})
it('sin respuesta al guardar, el aviso no muestra el texto del navegador y mantiene la duda', () => {
  const failure = describeCashError(new Error('Failed to fetch'))
  expect(failure).toMatchObject({ knownRejection: false, message: expect.stringContaining('No llegó la respuesta') })
})
