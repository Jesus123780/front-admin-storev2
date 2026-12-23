import type { SaleCancellationView } from 'npm-pkg-hook'

import {
  attemptFingerprint, dateInputToIso, followUpStep, isStoredAttempt, issueText, lifecycleSteps, needsReconciliation, statusOf
} from './cancellationFlow'

const view = (overrides: Partial<SaleCancellationView> = {}): SaleCancellationView => ({
  operationId: 'op-1', operationPhase: null, fiscalStatus: null, fiscalDocumentReference: null, fiscalIssuedAt: null,
  providerReference: null, providerAmountMinor: null, providerSettledAt: null, providerVerifiedAt: null,
  saleId: 's-1', saleReference: 'T-1', historicalState: 4, cancellationStatus: 'ELIGIBLE', commercialStatus: 'CONCLUIDA',
  canRequest: false, paymentKind: 'CARD', originalMerchandiseMinor: '100', originalCollectedMinor: '100', excludedChargesMinor: '0',
  confirmedRefundMinor: '0', pendingRefundMinor: '0', effectiveMerchandiseMinor: '100', verified: true, kardexVerified: true,
  cashVerified: true, providerVerified: false, issues: [], latestCancellationRefund: null, lines: [], ...overrides
} as SaleCancellationView)

describe('followUpStep', () => {
  it.each([
    [null, null, null],
    ['PENDING_EXTERNAL', 'NOT_EVALUATED', 'CONFIRM_EXTERNAL'],
    ['OPERATOR_CONFIRMED', 'NOT_EVALUATED', 'VERIFY_PROVIDER'],
    ['PREPARED', 'NOT_EVALUATED', 'RECOVER'],
    ['RECOVERY_REQUIRED', 'NOT_EVALUATED', 'RECOVER'],
    ['RECORDED_CASH', 'CREDIT_NOTE_PENDING', 'ISSUE_CREDIT_NOTE'],
    ['PROVIDER_VERIFIED', 'CREDIT_NOTE_PENDING', 'ISSUE_CREDIT_NOTE'],
    ['PROVIDER_VERIFIED', 'CREDIT_NOTE_ISSUED', 'CLOSED'],
    ['WITHDRAWN', 'NOT_REQUIRED', null],
    ['NEEDS_REVIEW', 'NOT_EVALUATED', 'CLOSE_REVIEW']
  ])('%s / %s → %s', (phase, fiscal, expected) => {
    expect(followUpStep(view({ operationPhase: phase as never, fiscalStatus: fiscal as never }))).toBe(expected)
  })
})

describe('lifecycleSteps', () => {
  it('externo: tras la confirmación del operador el paso actual es el proveedor', () => {
    expect(lifecycleSteps(view({ operationPhase: 'OPERATOR_CONFIRMED' })).map(step => `${step.id}:${step.status}`))
      .toEqual(['requested:done', 'operator:done', 'provider:current', 'fiscal:pending'])
  })
  it('efectivo: entregado y nota crédito registrada cierran todos los pasos', () => {
    expect(lifecycleSteps(view({ paymentKind: 'CASH', operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_ISSUED' })).map(step => step.status))
      .toEqual(['done', 'done'])
  })
})

describe('intentos guardados', () => {
  const attempt = { action: 'withdrawPending' as const, reference: 'T-1', input: { refundId: 'r-1', reason: 'x', idempotencyKey: 'k-1' } }
  it('la huella ignora la clave y distingue cualquier otro dato', () => {
    expect(attemptFingerprint(attempt)).toBe(attemptFingerprint({ ...attempt, input: { ...attempt.input, idempotencyKey: 'k-2' } }))
    expect(attemptFingerprint(attempt)).not.toBe(attemptFingerprint({ ...attempt, input: { ...attempt.input, reason: 'y' } }))
  })
  it('valida la forma de lo leído de sessionStorage', () => {
    expect(isStoredAttempt(attempt)).toBe(true)
    expect(isStoredAttempt({ ...attempt, action: 'pay' })).toBe(false)
    expect(isStoredAttempt({ ...attempt, input: { idempotencyKey: '' } })).toBe(false)
    expect(isStoredAttempt(null)).toBe(false)
  })
  it('una respuesta con la operación sin enlazar no libera el intento', () => {
    expect(needsReconciliation(view(), 'T-1')).toBe(false)
    expect(needsReconciliation(view(), 'T-2')).toBe(true)
    expect(needsReconciliation(view({ operationPhase: 'RECOVERY_REQUIRED' }), 'T-1')).toBe(true)
    expect(needsReconciliation(view({ issues: ['CANCELLATION_OPERATION_LINK_FAILED:abc'] }), 'T-1')).toBe(true)
  })
})

describe('dateInputToIso', () => {
  const ymd = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  it('rechaza fechas futuras e inválidas', () => {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1)
    expect(dateInputToIso(ymd(tomorrow))).toBeNull()
    expect(dateInputToIso('2026-13-40')).toBeNull()
    expect(dateInputToIso('ayer')).toBeNull()
  })
  it('hoy usa la hora actual (nunca futura); un día pasado usa el mediodía local', () => {
    const today = dateInputToIso(ymd(new Date()))
    expect(today).not.toBeNull()
    expect(Date.parse(today as string)).toBeLessThanOrEqual(Date.now())
    expect(dateInputToIso('2026-01-15')).toBe(new Date('2026-01-15T12:00:00').toISOString())
  })
})

describe('cancelación: estados, observaciones y seguimiento', () => {
  it('estado desconocido: se muestra legible y en revisión, nunca vacío', () => {
    expect(statusOf('ELIGIBLE')).toEqual({ label: 'Apta para cancelar', tone: 'success' })
    expect(statusOf('NEW_SERVER_STATE')).toEqual({ label: 'new server state', tone: 'review' })
  })

  it('observaciones: traduce por código (con detalle tras «:») y deja visibles las desconocidas', () => {
    expect(issueText('CANCELLATION_OPERATION_LINK_FAILED:op-9')).toBe('La devolución se registró pero no se pudo enlazar a la operación.')
    expect(issueText('OTRO_CODIGO')).toBe('OTRO_CODIGO')
  })

  it.each([
    [null, null, null],
    ['PENDING_EXTERNAL', null, 'CONFIRM_EXTERNAL'],
    ['OPERATOR_CONFIRMED', null, 'VERIFY_PROVIDER'],
    ['PREPARED', null, 'RECOVER'],
    ['RECOVERY_REQUIRED', null, 'RECOVER'],
    ['RECORDED_CASH', 'CREDIT_NOTE_PENDING', 'ISSUE_CREDIT_NOTE'],
    ['RECORDED_CASH', 'CREDIT_NOTE_ISSUED', 'CLOSED'],
    ['PROVIDER_VERIFIED', 'CREDIT_NOTE_PENDING', 'ISSUE_CREDIT_NOTE'],
    ['PROVIDER_VERIFIED', 'NOT_REQUIRED', 'CLOSED'],
    ['NEEDS_REVIEW', null, 'CLOSE_REVIEW'],
    ['WITHDRAWN', null, null]
  ] as const)('fase %s / fiscal %s → siguiente paso %s', (operationPhase, fiscalStatus, step) => {
    expect(followUpStep(view({ operationPhase, fiscalStatus } as Partial<SaleCancellationView>))).toBe(step)
  })

  it('sin vista no hay siguiente paso', () => {
    expect(followUpStep(null)).toBeNull()
  })

  it('externo: recorre solicitud → operador → proveedor → nota crédito', () => {
    const states = (operationPhase: string | null, fiscalStatus: string | null = null) =>
      lifecycleSteps(view({ operationPhase, fiscalStatus } as Partial<SaleCancellationView>)).map(step => step.status)
    expect(states('PENDING_EXTERNAL')).toEqual(['done', 'current', 'pending', 'pending'])
    expect(states('OPERATOR_CONFIRMED')).toEqual(['done', 'done', 'current', 'pending'])
    expect(states('PROVIDER_VERIFIED')).toEqual(['done', 'done', 'done', 'current'])
    expect(states('PROVIDER_VERIFIED', 'CREDIT_NOTE_ISSUED')).toEqual(['done', 'done', 'done', 'done'])
  })

  it('efectivo antes de entregar: el paso actual es la entrega', () => {
    expect(lifecycleSteps(view({ paymentKind: 'CASH', operationPhase: 'PREPARED' })).map(step => step.status)).toEqual(['current', 'pending'])
  })

  it.each([
    ['otra venta en la respuesta', { saleReference: 'T-2' }, true],
    ['operación interrumpida', { operationPhase: 'RECOVERY_REQUIRED' }, true],
    ['operación preparada', { operationPhase: 'PREPARED' }, true],
    ['falta enlazar la devolución', { issues: ['CANCELLATION_REFUND_LINK_PENDING'] }, true],
    ['enlace fallido', { issues: ['CANCELLATION_OPERATION_LINK_FAILED:op-1'] }, true],
    ['operación completa', { operationPhase: 'RECORDED_CASH' }, false]
  ] as const)('%s: conservar el intento = %s', (_label, overrides, keep) => {
    expect(needsReconciliation(view(overrides as Partial<SaleCancellationView>), 'T-1')).toBe(keep)
  })
})
