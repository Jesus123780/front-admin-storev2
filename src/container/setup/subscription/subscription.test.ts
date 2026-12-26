import {
  attemptTracking, canStartCheckout, checkoutOpening, dailyCostCeiling, daysLeft, describeSubscription, dropStoredAttempt, failedPaymentMessage, featuredPlan, intervalSuffix, isFinalAttempt, isStaleAnswer,
  type LicensePlanPrice, type LicenseStatus, needsPlanChoice, paymentPhase, pendingRenewalMessage, pollDelay, readStoredAttempt, sortPlans, storeAttempt,
  waitingStep
} from './subscription'

const NOW = new Date('2027-03-01T14:00:00.000Z')
const base: LicenseStatus = {
  licensing: 'ENABLED', mode: 'ENFORCE', enrolled: true, state: 'TRIALING', commercialAllowed: true, salesBlocked: false, openWork: false,
  message: null, trialEndsAt: '2027-03-06T14:00:00.000Z', entitledUntil: '2027-03-06T14:00:00.000Z', coverageEndsAt: null, planCode: null
}

describe('daysLeft', () => {
  it('rounds up and never goes negative', () => {
    expect(daysLeft('2027-03-06T14:00:00.000Z', NOW)).toBe(5)
    expect(daysLeft('2027-03-01T17:00:00.000Z', NOW)).toBe(1)
    expect(daysLeft('2027-02-27T00:00:00.000Z', NOW)).toBe(0)
    expect(daysLeft(null, NOW)).toBeNull()
    expect(daysLeft('no-date', NOW)).toBeNull()
  })
})

describe('describeSubscription', () => {
  it('offers the 5-day trial to a store that never activated it', () => {
    const view = describeSubscription({ ...base, enrolled: false, state: 'BLOCKED_NO_LICENSE', salesBlocked: true }, NOW)
    expect(view).toMatchObject({ canActivate: true, showPlans: false, tone: 'warning', title: 'Prueba todo gratis por 5 días' })
  })

  it('counts the trial days and offers the plans without losing them', () => {
    expect(describeSubscription(base, NOW)).toMatchObject({ title: 'Te quedan 5 días de prueba', showPlans: true, canActivate: false, tone: 'info' })
    expect(describeSubscription({ ...base, entitledUntil: '2027-03-02T10:00:00.000Z' }, NOW)).toMatchObject({ title: 'Te queda 1 día de prueba', tone: 'warning' })
    expect(describeSubscription(base, NOW).body).toContain('no pierdes los días')
  })

  it('shows a paid plan as up to date, without plans', () => {
    expect(describeSubscription({ ...base, state: 'ACTIVE', coverageEndsAt: '2027-04-06T14:00:00.000Z' }, NOW))
      .toMatchObject({ tone: 'success', showPlans: false, title: 'Tu plan está al día' })
  })

  it('blocked states show the backend message and the plans', () => {
    const view = describeSubscription({ ...base, state: 'BLOCKED_TRIAL_EXPIRED', salesBlocked: true, message: 'Tu prueba gratis terminó. Elige un plan para seguir vendiendo.' }, NOW)
    expect(view).toMatchObject({ tone: 'danger', showPlans: true, title: 'Tu prueba gratis terminó', body: expect.stringContaining('Elige un plan') })
  })

  it('never presents a connectivity problem as a debt', () => {
    expect(describeSubscription({ ...base, state: 'LICENSE_UNVERIFIED' }, NOW)).toMatchObject({ showPlans: false, title: 'Conecta este equipo a internet' })
    // A saved permit nobody can read, and renewing failed: activating again is the way out.
    expect(describeSubscription({ ...base, state: 'LICENSE_UNVERIFIED', entitledUntil: null, lastError: 'Sin acceso' }, NOW)).toMatchObject({ canActivate: true, title: 'Activa de nuevo este equipo' })
    expect(describeSubscription({ ...base, state: 'LICENSE_UNVERIFIED', entitledUntil: null, lastError: null }, NOW)).toMatchObject({ canActivate: false })
  })
})

describe('plans', () => {
  const plan = (over: Partial<LicensePlanPrice>): LicensePlanPrice => ({
    priceId: 'p', planCode: 'pos-todo-incluido', planName: 'Todo incluido', label: 'Mensual', intervalUnit: 'MONTH', intervalCount: 1,
    amountCents: 2_990_000, currency: 'COP', monthlyEquivalentCents: 2_990_000, savingsCents: null, ...over
  })
  it('orders monthly first and labels intervals', () => {
    const sorted = sortPlans([plan({ priceId: 'a', intervalCount: 12, amountCents: 29_900_000 }), plan({ priceId: 'm' })])
    expect(sorted.map(p => p.priceId)).toEqual(['m', 'a'])
    expect(intervalSuffix(sorted[0])).toBe('/mes')
    expect(intervalSuffix(sorted[1])).toBe('/año')
    expect(intervalSuffix(plan({ intervalCount: 3 }))).toBe('/3 meses')
  })
  it('stops polling only on final payment states', () => {
    expect(isFinalAttempt('APPROVED')).toBe(true)
    expect(isFinalAttempt('DECLINED')).toBe(true)
    expect(isFinalAttempt('PENDING')).toBe(false)
    expect(isFinalAttempt('CREATED')).toBe(false)
  })
})

describe('checkoutOpening', () => {
  it('hands the provider page to the system browser in the desktop app', () => {
    expect(checkoutOpening({ electron: { ipcRenderer: { invoke: () => null } } })).toBe('EXTERNAL')
    expect(checkoutOpening({ navigator: { userAgent: 'Mozilla/5.0 Chrome/120 Electron/30.0.0 Safari/537.36' } })).toBe('EXTERNAL')
  })

  it('keeps the synchronous popup in a web browser', () => {
    expect(checkoutOpening({ electron: null, navigator: { userAgent: 'Mozilla/5.0 Chrome/120 Safari/537.36' } })).toBe('POPUP')
    expect(checkoutOpening({ electron: {} })).toBe('POPUP')
    expect(checkoutOpening(undefined)).toBe('POPUP')
  })
})

describe('paymentPhase', () => {
  it('only treats the plan as active when billing confirms the renewal', () => {
    expect(paymentPhase({ status: 'APPROVED', licenseRenewed: true })).toBe('ACTIVE')
    expect(paymentPhase({ status: 'APPROVED', licenseRenewed: false, renewalError: 'refresh failed' })).toBe('PENDING_RENEWAL')
    expect(paymentPhase({ status: 'APPROVED', licenseRenewed: null })).toBe('PENDING_RENEWAL')
    expect(paymentPhase({ status: 'APPROVED' })).toBe('PENDING_RENEWAL')
  })

  it('maps in-flight, failed and absent attempts', () => {
    expect(paymentPhase(null)).toBe('NONE')
    expect(paymentPhase({ status: 'CREATED' })).toBe('WAITING')
    expect(paymentPhase({ status: 'PENDING', licenseRenewed: null })).toBe('WAITING')
    for (const status of ['DECLINED', 'ERROR', 'VOIDED', 'EXPIRED']) {expect(paymentPhase({ status })).toBe('FAILED')}
  })
})

describe('canStartCheckout', () => {
  it('blocks a second charge while paying or charged without renewal', () => {
    expect(canStartCheckout('WAITING')).toBe(false)
    expect(canStartCheckout('PENDING_RENEWAL')).toBe(false)
    expect(canStartCheckout('NONE')).toBe(true)
    expect(canStartCheckout('FAILED')).toBe(true)
    expect(canStartCheckout('ACTIVE')).toBe(true)
  })
})

describe('pendingRenewalMessage', () => {
  it('warns not to pay again and appends the billing detail when present', () => {
    expect(pendingRenewalMessage({ status: 'APPROVED', licenseRenewed: false, renewalError: ' Licencia bloqueada ' }))
      .toBe('Recibimos tu pago, pero el plan aún no se activa. No pagues de nuevo: reintenta la verificación. Detalle: Licencia bloqueada')
    expect(pendingRenewalMessage({ status: 'APPROVED', licenseRenewed: null })).not.toContain('Detalle')
  })
})

describe('página de planes', () => {
  const monthly: LicensePlanPrice = {
    priceId: 'm', planCode: 'pos-todo-incluido', planName: 'Todo incluido', label: 'Mensual', intervalUnit: 'MONTH', intervalCount: 1,
    amountCents: 2_990_000, currency: 'COP', monthlyEquivalentCents: 2_990_000, savingsCents: null
  }
  const annual: LicensePlanPrice = { ...monthly, priceId: 'a', label: 'Anual', intervalCount: 12, amountCents: 29_900_000, savingsCents: 5_980_000 }

  it('pide elegir plan solo sin licencia activada', () => {
    expect(needsPlanChoice({ ...base, enrolled: false })).toBe(true)
    expect(needsPlanChoice({ ...base, state: 'BLOCKED_NO_LICENSE' })).toBe(true)
    expect(needsPlanChoice(base)).toBe(false)
    expect(needsPlanChoice({ ...base, state: 'BLOCKED_TRIAL_EXPIRED' })).toBe(false)
    expect(needsPlanChoice({ ...base, licensing: 'DISABLED', enrolled: false })).toBe(false)
  })

  it('el costo diario queda siempre por debajo del valor anunciado', () => {
    expect(dailyCostCeiling(monthly)).toBe(1000)
    expect(dailyCostCeiling(annual)).toBe(900)
    expect(dailyCostCeiling({ ...monthly, intervalUnit: 'DAY' })).toBeNull()
  })

  it('destaca el precio con mayor ahorro', () => {
    expect(featuredPlan([monthly, annual])).toBe(annual)
    expect(featuredPlan([monthly])).toBeNull()
  })

  it('conserva el pago en curso por comercio y descarta los de más de un día', () => {
    const attempt = { id: 'x', startedAt: 1_000, url: 'https://pay.test/x', expiresAt: '2027-03-01T10:00:00.000Z' }
    storeAttempt('s1', attempt)
    expect(readStoredAttempt('s1', 2_000)).toEqual(attempt)
    expect(readStoredAttempt('s2', 2_000)).toBeNull()
    expect(readStoredAttempt('s1', 1_001 + 86_400_000)).toBeNull()
    window.localStorage.clear()
  })

  it('entre pestañas gana el pago más nuevo y cada una borra solo el suyo', () => {
    const older = { id: 'x', startedAt: Date.now() - 60_000, url: null, expiresAt: null }
    const newer = { ...older, id: 'y', startedAt: Date.now() }
    storeAttempt('s1', older)
    storeAttempt('s1', newer)
    storeAttempt('s1', older)
    expect(readStoredAttempt('s1')).toEqual(newer)
    dropStoredAttempt('s1', 'x')
    expect(readStoredAttempt('s1')).toEqual(newer)
    dropStoredAttempt('s1', 'y')
    expect(readStoredAttempt('s1')).toBeNull()
  })
})

describe('seguimiento del pago', () => {
  it('distingue pagar, banco, enlace vencido y revisión', () => {
    const expiresAt = new Date(10_000).toISOString()
    expect(waitingStep({ status: 'CREATED', expiresAt }, 9_999)).toBe('PAY')
    expect(waitingStep({ status: 'CREATED', expiresAt }, 10_000)).toBe('LINK_ENDED')
    expect(waitingStep({ status: 'CREATED' }, 10_000)).toBe('PAY')
    expect(waitingStep({ status: 'PENDING', expiresAt }, 20_000)).toBe('BANK')
    expect(waitingStep({ status: 'UNKNOWN', expiresAt }, 20_000)).toBe('REVIEW')
  })

  it('explica cada cierre sin pago', () => {
    expect(failedPaymentMessage('EXPIRED')).toContain('venció')
    expect(failedPaymentMessage('DECLINED')).toContain('rechazado')
    expect(failedPaymentMessage('ERROR')).toContain('no se completó')
  })

  it('consulta más despacio con el tiempo, sin detenerse', () => {
    expect(pollDelay(0)).toBe(5_000)
    expect(pollDelay(16 * 60_000)).toBe(30_000)
    expect(pollDelay(60 * 60_000)).toBe(180_000)
    expect(pollDelay(20 * 3_600_000)).toBe(180_000)
  })

  it('un rechazado se sigue despacio hasta 2 min después de vencer el enlace', () => {
    const expiresAt = new Date(1_000_000).toISOString()
    for (const status of ['DECLINED', 'ERROR']) {
      expect(attemptTracking({ status, expiresAt }, 1_119_999)).toBe('SLOW')
      expect(attemptTracking({ status, expiresAt }, 1_120_000)).toBe('NONE')
      expect(attemptTracking({ status })).toBe('NONE')
    }
    expect(attemptTracking({ status: 'VOIDED', expiresAt }, 0)).toBe('NONE')
  })

  it('una respuesta atrasada no deshace el estado; un reintento sí lo cambia', () => {
    expect(isStaleAnswer('APPROVED', 'DECLINED')).toBe(true)
    expect(isStaleAnswer('APPROVED', 'VOIDED')).toBe(false)
    expect(isStaleAnswer('DECLINED', 'CREATED')).toBe(true)
    expect(isStaleAnswer('DECLINED', 'PENDING')).toBe(false)
    expect(isStaleAnswer('ERROR', 'APPROVED')).toBe(false)
    expect(isStaleAnswer('EXPIRED', 'PENDING')).toBe(true)
    expect(isStaleAnswer('PENDING', 'CREATED')).toBe(true)
    expect(isStaleAnswer('CREATED', 'PENDING')).toBe(false)
    expect(isStaleAnswer('PENDING', 'DECLINED')).toBe(false)
  })

  it('un pago sin confirmar no se consulta por tiempo', () => {
    expect(attemptTracking(null)).toBe('NONE')
    expect(attemptTracking({ status: 'CREATED' })).toBe('TIMED')
    expect(attemptTracking({ status: 'PENDING' })).toBe('TIMED')
    expect(attemptTracking({ status: 'UNKNOWN' })).toBe('ON_RETURN')
    expect(attemptTracking({ status: 'APPROVED' })).toBe('NONE')
  })
})
