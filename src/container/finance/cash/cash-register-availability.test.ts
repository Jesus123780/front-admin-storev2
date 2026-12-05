import type { CashRegister } from 'npm-pkg-hook'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { describeCashError } from './cash-operation-result'
import { registerAvailabilityLabel, suggestedRegister } from './cash-register-availability'

const occupied = { id: 'otra', availability: 'OCCUPIED' } as CashRegister
const own = { id: 'mia', availability: 'OWN_SHIFT' } as CashRegister
const available = { id: 'libre', availability: 'AVAILABLE' } as CashRegister

it('genera una clave de caja sin depender de crypto.randomUUID', () => {
  expect(newIdempotencyKey({ getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) }))
    .toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
})

it('prefiere el turno propio y no sugiere cajas ocupadas', () => {
  expect(suggestedRegister([occupied])).toBeUndefined()
  expect(suggestedRegister([occupied, available])).toBe(available)
  expect(suggestedRegister([occupied, available, own])).toBe(own)
  expect(registerAvailabilityLabel(occupied)).toBe('Ocupada por otro operador')
})

it('libera el intento solo ante un 400 GraphQL confirmado antes de ejecutar la mutación', () => {
  const errors = [{ extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }]
  expect(describeCashError({ networkError: { statusCode: 400, result: { errors } } }))
    .toMatchObject({ code: 'GRAPHQL_VALIDATION_FAILED', knownRejection: true })
  expect(describeCashError({ networkError: { statusCode: 400, result: { errors: [] } } }).knownRejection).toBe(false)
  expect(describeCashError({ networkError: { statusCode: 500, result: { errors } } }).knownRejection).toBe(false)
})
