import type { CashRegister, CashSession } from 'npm-pkg-hook'

import {
 canApproveSession, cashGuide, closesSession, closeSteps 
} from './cash-guide'

const access = { canManage: true, canOpen: true, canClose: true, canApprove: true, actorId: 'yo', allowSelfApproval: false, isSuperAdmin: false }
const box = (extra: Partial<CashRegister> = {}) => ({ id: 'c1', name: 'Barra', active: true, availability: 'AVAILABLE', ...extra }) as CashRegister
const shift = (extra: Partial<CashSession> = {}) => ({ id: 's1', registerId: 'c1', status: 'OPEN', openedBy: 'yo', closingCountId: null, varianceMinor: null, blindCountRequired: true, approvedBy: null, ...extra }) as CashSession
const guide = (input: Partial<Parameters<typeof cashGuide>[0]> = {}) => cashGuide({ access, registers: [box()], selected: box(), session: null, ...input })

describe('guía de caja', () => {
  it('sin cajas ofrece crear solo a quien puede configurar', () => {
    expect(guide({ registers: [], selected: undefined })).toMatchObject({ stage: 'NO_REGISTERS', action: 'CREATE' })
    expect(guide({ registers: [], selected: undefined, access: { ...access, canManage: false } }).action).toBeUndefined()
  })
  it('distingue una caja inactiva de una sin elegir', () => {
    expect(guide({ registers: [box({ active: false })], selected: undefined }).stage).toBe('ALL_INACTIVE')
    expect(guide({ selected: undefined })).toMatchObject({ stage: 'CHOOSE' })
  })
  it('caja libre: abrir solo con permiso', () => {
    expect(guide()).toMatchObject({ stage: 'READY_TO_OPEN', action: 'OPEN' })
    expect(guide({ access: { ...access, canOpen: false } }).action).toBeUndefined()
  })
  it('caja ocupada: sugiere configurar otra solo si no queda ninguna libre', () => {
    const selected = box({ availability: 'OCCUPIED' })
    expect(guide({ registers: [selected], selected })).toMatchObject({ stage: 'OCCUPIED', action: 'MANAGE' })
    expect(guide({ registers: [selected, box({ id: 'c2' })], selected }).action).toBeUndefined()
  })
  it('sin confirmación no afirma que otra persona tenga el turno', () => {
    for (const availability of ['OWN_SHIFT', null] as const) {
      expect(guide({ selected: box({ availability }) })).toMatchObject({ stage: 'SHIFT_SYNC', action: 'RETRY' })
    }
    expect(guide({ shiftFailed: true })).toMatchObject({ stage: 'SHIFT_UNKNOWN', action: 'RETRY' })
    expect(guide({ selected: box({ availability: 'OCCUPIED' }), shiftFailed: true }).stage).toBe('OCCUPIED')
  })
  it('no pide contar ni cerrar a quien no tiene permiso', () => {
    const noClose = { ...access, canClose: false }
    for (const closingCountId of [null, 'a']) {
      expect(guide({ access: noClose, session: shift({ status: 'CLOSING', closingCountId }) }).description).toContain('Tu rol no puede contar ni cerrar')
    }
    expect(guide({ access: { ...noClose, canApprove: false }, session: shift({ status: 'PENDING_APPROVAL', closingCountId: 'a' }) }).description).not.toContain('volver a contar')
  })
  it('sigue las etapas reales del cierre', () => {
    expect(guide({ session: shift() }).stage).toBe('OPEN')
    expect(guide({ session: shift({ status: 'CLOSING' }) }).stage).toBe('COUNT')
    expect(guide({ session: shift({ status: 'CLOSING', closingCountId: 'a' }) }).stage).toBe('FINISH')
    expect(guide({ session: shift({ status: 'CLOSING', openedBy: 'otra' }) }).stage).toBe('OTHER_CLOSING')
  })
  it('la guía del arqueo ciego no menciona importes', () => {
    expect(guide({ session: shift({ status: 'CLOSING', expectedBalanceMinor: '12300000' }) }).description).not.toMatch(/\d/)
  })
})

describe('turno de otra persona', () => {
  const owner = { ...access, isSuperAdmin: true }
  const taken = { reason: '[CIERRE POR EL PROPIETARIO] No volvió' }
  it('solo el propietario puede tomarlo, en cualquier etapa sin cerrar', () => {
    for (const status of ['OPEN', 'CLOSING', 'PENDING_APPROVAL'] as const) {
      const session = shift({ status, openedBy: 'otra', closingCountId: status === 'PENDING_APPROVAL' ? 'a' : null })
      expect([status, guide({ access: owner, session }).action]).toEqual([status, 'TAKE_OVER'])
      expect(guide({ session }).action).not.toBe('TAKE_OVER')
    }
    expect(guide({ access: owner, session: shift() }).action).toBeUndefined()
  })
  it('una vez tomado, sigue el conteo y el cierre como si fuera suyo, sin llamarlo arqueo ciego', () => {
    const counting = shift({ status: 'CLOSING', openedBy: 'otra', ...taken })
    expect(guide({ access: owner, session: counting })).toMatchObject({ stage: 'COUNT' })
    expect(guide({ access: owner, session: counting }).description).not.toContain('ciego')
    expect(guide({ access: owner, session: { ...counting, closingCountId: 'a' } as CashSession }).stage).toBe('FINISH')
    expect(guide({ session: counting }).stage).toBe('OTHER_CLOSING')
  })
  it('las notas de un turno abierto no cuentan como tomado', () => {
    expect(closesSession({ access: owner, session: shift({ openedBy: 'otra', ...taken }) })).toBe(false)
  })
})

describe('aprobación de la diferencia', () => {
  const pending = shift({ status: 'PENDING_APPROVAL', closingCountId: 'a' })
  it('exige una segunda persona salvo dueño u operador único autorizado', () => {
    expect(canApproveSession({ access, session: pending })).toBe(false)
    expect(canApproveSession({ access: { ...access, isSuperAdmin: true }, session: pending })).toBe(true)
    expect(canApproveSession({ access: { ...access, allowSelfApproval: true }, session: pending })).toBe(true)
    expect(canApproveSession({ access, session: { ...pending, openedBy: 'otra' } })).toBe(true)
    expect(canApproveSession({ access: { ...access, isSuperAdmin: true }, session: { ...pending, status: 'CLOSING' } })).toBe(false)
    expect(canApproveSession({ access: { ...access, canApprove: false }, session: { ...pending, openedBy: 'otra' } })).toBe(false)
  })
  it('el paso de aprobación aparece solo si hizo falta', () => {
    const ids = (session: CashSession) => closeSteps(session).map(step => `${step.id}:${step.status}`)
    expect(ids(shift({ status: 'CLOSING' }))).toEqual(['count:current', 'close:pending'])
    expect(ids(pending)).toEqual(['count:done', 'approve:current', 'close:pending'])
    expect(ids(shift({ status: 'CLOSING', closingCountId: 'a', approvedBy: 'otra' }))).toEqual(['count:done', 'approve:done', 'close:current'])
  })
})
