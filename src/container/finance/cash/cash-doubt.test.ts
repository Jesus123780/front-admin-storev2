import type { CashRegister, CashSession } from 'npm-pkg-hook'

import {
 type Doubt, doubtHint, resolveDoubt, type ServerView 
} from './cash-doubt'
import { EMPTY_REGISTER } from './register-form'

const shift = (extra: Partial<CashSession> = {}) => ({ id: 's1', registerId: 'A', status: 'CLOSING', openedBy: 'yo', version: 5, closingCountId: null, approvedBy: null, ...extra }) as CashSession
const view = (extra: Partial<ServerView> = {}): ServerView => ({ registerId: 'A', shiftKnown: true, session: shift(), actorId: 'yo', registers: [], ...extra })
const doubt = (operation: Doubt['operation'], target: Doubt['target'] = {}): Doubt => ({ operation, target: { registerId: 'A', sessionId: 's1', version: 5, closingCountId: null, ...target } })

it('un arqueo intermedio nunca se libera solo: una venta también cambia la versión y repetirlo lo duplicaría', () => {
  expect(resolveDoubt(doubt('count', { phase: 'INTERMEDIATE' }), view({ session: shift({ status: 'OPEN', version: 9 }) }))).toBeNull()
  expect(resolveDoubt(doubt('count', { phase: 'CLOSING' }), view({ session: shift({ version: 9 }) }))).toMatchObject({ confirmed: false })
  expect(doubtHint('count', { phase: 'INTERMEDIATE' })).toMatch(/Repetirlo crea otro registro/)
})

describe('operación en duda', () => {
  it('cerrar: solo lo confirma la misma caja, consultada y sin ese turno', () => {
    expect(resolveDoubt(doubt('finalize'), view({ session: null }))).toMatchObject({ confirmed: true, message: 'El turno sí quedó cerrado.' })
    expect(resolveDoubt(doubt('finalize'), view({ session: shift({ id: 's2' }) }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('finalize'), view({ session: shift({ status: 'CLOSED' }) }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('finalize'), view({ registerId: 'B', session: null }))).toBeNull()
    expect(resolveDoubt(doubt('finalize'), view({ shiftKnown: false, session: null }))).toBeNull()
    expect(resolveDoubt(doubt('finalize'), view())).toBeNull()
  })
  it('iniciar cierre y abrir: exigen que el turno sea propio y de esa caja', () => {
    const moved = shift({ version: 6 })
    expect(resolveDoubt(doubt('begin'), view({ session: moved }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('begin'), view({ session: { ...moved, openedBy: 'otra' } }))).toMatchObject({ confirmed: false })
    expect(resolveDoubt(doubt('begin'), view({ session: { ...moved, openedBy: 'otra', reason: '[CIERRE POR EL PROPIETARIO] No volvió' } }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('begin'), view({ registerId: 'B', session: { ...moved, id: 's2', registerId: 'B' } }))).toBeNull()
    expect(resolveDoubt(doubt('begin'), view({ session: { ...moved, id: 's2' } }))).toBeNull()
    expect(resolveDoubt(doubt('open'), view())).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('open'), view({ session: shift({ openedBy: 'otra' }) }))).toBeNull()
    expect(resolveDoubt(doubt('open'), view({ registerId: 'B' }))).toBeNull()
  })
  it('con versión mayor libera; solo afirma si hay evidencia concreta', () => {
    const counted = shift({ version: 6, closingCountId: 'c2' })
    expect(resolveDoubt(doubt('count'), view({ session: counted }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('count'), view({ session: shift({ version: 6, status: 'OPEN' }) }))).toMatchObject({ confirmed: false, message: expect.stringContaining('Revisa su estado actual') })
    expect(resolveDoubt(doubt('recount', { closingCountId: 'c1' }), view({ session: counted }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('recount', { closingCountId: 'c2' }), view({ session: counted }))).toMatchObject({ confirmed: false })
    expect(resolveDoubt(doubt('approve'), view({ session: { ...counted, approvedBy: 'yo' } }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(doubt('approve'), view({ session: counted }))).toMatchObject({ confirmed: false })
    expect(resolveDoubt(doubt('finalize'), view({ session: counted }))).toMatchObject({ confirmed: false })
    expect(resolveDoubt(doubt('count'), view())).toBeNull()
  })
  it('un movimiento nunca se libera solo: una venta también sube la versión', () => {
    for (const operation of ['movement', 'payout', 'reverse', 'method'] as const) {
      expect(resolveDoubt(doubt(operation), view({ session: shift({ version: 9 }) }))).toBeNull()
    }
  })
  it('caja: afirma solo si el servidor tiene los mismos datos', () => {
    const form = { ...EMPTY_REGISTER, code: 'C1', name: 'Barra' }
    const row = { id: 'A', code: 'C1', name: 'Barra', defaultFloatMinor: '15000000', minimumFloatMinor: '0', closingToleranceMinor: '100000', blindCountRequired: true, active: true, revision: 2 } as CashRegister
    const create: Doubt = { operation: 'register', target: { form } }, edit: Doubt = { operation: 'register', target: { form, registerId: 'A', revision: 1 } }
    expect(resolveDoubt(create, view())).toBeNull()
    expect(resolveDoubt(create, view({ registers: [row] }))).toMatchObject({ confirmed: true, registerId: 'A' })
    expect(resolveDoubt(create, view({ registers: [{ ...row, name: 'Otra' }] }))).toMatchObject({ confirmed: false })
    expect(resolveDoubt(edit, view({ registers: [row] }))).toMatchObject({ confirmed: true })
    expect(resolveDoubt(edit, view({ registers: [{ ...row, revision: 1 }] }))).toBeNull()
    expect(resolveDoubt(edit, view({ registers: [{ ...row, name: 'Otra' }] }))).toMatchObject({ confirmed: false })
  })
})
