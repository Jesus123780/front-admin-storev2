import { getDateFormatter } from 'npm-pkg-hook'
export interface LicenseStatus {
  licensing: 'ENABLED' | 'DISABLED' | string
  mode: string
  enrolled: boolean
  state: string
  commercialAllowed: boolean
  salesBlocked: boolean
  /** No plan, but tables, orders or a cash session were left open: they can still be charged and closed. */
  openWork: boolean
  message: string | null
  /** Why the last renewal failed; owner only. */
  lastError?: string | null
  trialEndsAt: string | null
  entitledUntil: string | null
  coverageEndsAt: string | null
  planCode: string | null
}

export interface LicensePlanPrice {
  priceId: string
  planCode: string
  planName: string
  label: string
  intervalUnit: string
  intervalCount: number
  amountCents: number
  currency: string
  monthlyEquivalentCents: number
  savingsCents: number | null
}

export type SubscriptionTone = 'info' | 'success' | 'warning' | 'danger'

export interface SubscriptionView {
  tone: SubscriptionTone
  eyebrow: string
  title: string
  body: string
  /** Owner can start the 5-day trial (links this store with their Google account). */
  canActivate: boolean
  /** Plans are offered (trial running, unpaid or expired). */
  showPlans: boolean
}

export const DAY_MS = 86_400_000
export const TRIAL_DAYS = 5

/** Whole days left, rounded up (a trial ending in 3 h shows "1 día"). Never negative. */
export const daysLeft = (iso: string | null, now: Date): number | null => {
  if (!iso) {return null}
  const end = Date.parse(iso)
  if (!Number.isFinite(end)) {return null}
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS))
}

export const formatDate = (iso: string | null): string => {
  return getDateFormatter().formatLongDate(iso)
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** A paid term is running: only then is there a renewal to cancel. */
export const hasPaidTerm = (status: Pick<LicenseStatus, 'enrolled' | 'coverageEndsAt'>, now: Date): boolean =>
  status.enrolled && Date.parse(status.coverageEndsAt ?? '') > now.getTime()

/** Copy and affordances of the subscription card, from the license state only (no invented data). */
export const describeSubscription = (status: LicenseStatus, now: Date): SubscriptionView => {
  if (!status.enrolled || status.state === 'BLOCKED_NO_LICENSE') {
    return {
      tone: status.salesBlocked ? 'warning' : 'info',
      eyebrow: 'Prueba gratis',
      title: `Prueba todo gratis por ${TRIAL_DAYS} días`,
      body: 'Sin tarjeta y sin compromiso. Al terminar, eliges el plan y pagas en línea.',
      canActivate: true,
      showPlans: false
    }
  }
  const left = daysLeft(status.entitledUntil, now)
  // Paid during the trial: billing keeps TRIALING until it ends, but there is nothing left to pay.
  if (status.state === 'TRIALING' && status.coverageEndsAt && Date.parse(status.coverageEndsAt) > now.getTime()) {
    return {
      tone: 'success',
      eyebrow: 'Plan activo',
      title: 'Tu plan está al día',
      body: `Pagado hasta el ${formatDate(status.coverageEndsAt)}. Conservas los días de prueba que te quedan.`,
      canActivate: false,
      showPlans: false
    }
  }
  switch (status.state) {
    case 'TRIALING':
      return {
        tone: left !== null && left <= 1 ? 'warning' : 'info',
        eyebrow: 'Prueba gratis activa',
        title: left === null ? 'Tu prueba gratis está activa' : left === 0 ? 'Tu prueba gratis termina hoy' : `Te ${left === 1 ? 'queda' : 'quedan'} ${plural(left, 'día', 'días')} de prueba`,
        body: `Hasta el ${formatDate(status.entitledUntil)}. Si eliges tu plan ahora, no pierdes los días que te quedan: el pago empieza al terminar la prueba.`,
        canActivate: false,
        showPlans: true
      }
    case 'ACTIVE':
      return {
        tone: 'success',
        eyebrow: 'Plan activo',
        title: 'Tu plan está al día',
        body: status.coverageEndsAt ? `Pagado hasta el ${formatDate(status.coverageEndsAt)}.` : 'Tu suscripción está activa.',
        canActivate: false,
        showPlans: false
      }
    case 'PAST_DUE':
      return {
        tone: 'warning',
        eyebrow: 'Pago pendiente',
        title: 'Renueva tu plan',
        body: `Tu periodo pagado terminó. Puedes vender hasta el ${formatDate(status.entitledUntil)}.`,
        canActivate: false,
        showPlans: true
      }
    case 'LICENSE_UNVERIFIED': {
      // Nothing readable was saved and renewing failed: activating again repairs it (billing never restarts the trial).
      const unreadable = status.entitledUntil === null && Boolean(status.lastError)
      return {
        tone: 'warning',
        eyebrow: 'Sin verificar',
        title: unreadable ? 'Activa de nuevo este equipo' : 'Conecta este equipo a internet',
        body: status.message ?? 'No pudimos verificar tu suscripción. No es un cobro pendiente.',
        canActivate: unreadable,
        showPlans: false
      }
    }
    default:
      return {
        tone: 'danger',
        eyebrow: status.state === 'BLOCKED_TRIAL_EXPIRED' ? 'Prueba terminada' : 'Ventas en pausa',
        title: status.state === 'BLOCKED_TRIAL_EXPIRED' ? 'Tu prueba gratis terminó' : 'Elige un plan para seguir vendiendo',
        body: status.message ?? 'Elige un plan para seguir vendiendo.',
        canActivate: false,
        showPlans: true
      }
  }
}

/** Monthly first, then longer intervals. */
export const sortPlans = (plans: LicensePlanPrice[]): LicensePlanPrice[] =>
  [...plans].sort((a, b) => (a.intervalCount - b.intervalCount) || (a.amountCents - b.amountCents))

export const intervalSuffix = (plan: Pick<LicensePlanPrice, 'intervalUnit' | 'intervalCount'>): string => {
  if (plan.intervalUnit === 'MONTH' && plan.intervalCount === 1) {return '/mes'}
  if (plan.intervalUnit === 'MONTH' && plan.intervalCount === 12) {return '/año'}
  return plan.intervalUnit === 'MONTH' ? `/${plan.intervalCount} meses` : ''
}

/** Terminal payment states (polling stops). */
export const isFinalAttempt = (status: string): boolean =>
  ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED', 'EXPIRED'].includes(status)

export type CheckoutOpening = 'POPUP' | 'EXTERNAL'

/**
 * How the provider checkout page is opened. Web: a blank popup opened synchronously (dodges popup
 * blockers) and navigated once billing returns the URL. Desktop app: no blank popup; the URL itself
 * goes through `window.open`, which the main process denies and hands to the system browser
 * (electron/src/services/externalNavigation.ts), so the external page never runs inside the app with
 * the preload bridge. The URL stays visible to copy as a fallback.
 */
export const checkoutOpening = (host: { electron?: { ipcRenderer?: unknown } | null, navigator?: { userAgent?: string } } | undefined): CheckoutOpening =>
  host?.electron?.ipcRenderer || /Electron/.test(host?.navigator?.userAgent ?? '') ? 'EXTERNAL' : 'POPUP'

/** Last known state of a checkout attempt (billing via backend). */
export interface AttemptOutcome {
  status: string
  /** When the payment page stops accepting the payment. */
  expiresAt?: string | null
  /** null unless APPROVED; true once the store may sell again; false when the license refresh failed. */
  licenseRenewed?: boolean | null
  renewalError?: string | null
}

export type RefusedStatus = 'DECLINED' | 'ERROR'

export type PaymentPhase = 'NONE' | 'WAITING' | 'ACTIVE' | 'PENDING_RENEWAL' | 'FAILED'

/**
 * Charged but not renewed (APPROVED without licenseRenewed === true) is its own phase: the plan is
 * NOT active and paying again would create a second charge (each click uses a new idempotency key).
 */
export const paymentPhase = (outcome: AttemptOutcome | null): PaymentPhase => {
  if (!outcome) {return 'NONE'}
  if (outcome.status === 'APPROVED') {return outcome.licenseRenewed === true ? 'ACTIVE' : 'PENDING_RENEWAL'}
  return isFinalAttempt(outcome.status) ? 'FAILED' : 'WAITING'
}

/** Billing does not know the attempt for this store (another environment or a re-linked store): nothing to wait for. */
export const isUnknownAttempt = (status: string | null | undefined): boolean => status === 'NOT_FOUND'

/** What the owner sees while the result is not known. */
export type WaitingStep = 'PAY' | 'BANK' | 'LINK_ENDED' | 'REVIEW'

export const waitingStep = (outcome: AttemptOutcome, now: number = Date.now()): WaitingStep => {
  if (outcome.status === 'PENDING') {return 'BANK'}
  if (outcome.status === 'UNKNOWN') {return 'REVIEW'}
  const end = outcome.expiresAt ? Date.parse(outcome.expiresAt) : NaN
  return Number.isFinite(end) && now >= end ? 'LINK_ENDED' : 'PAY'
}

/** Billing closes an unpaid link this long after its end (payments sent in the last second). */
const LINK_GRACE_MS = 2 * 60_000
/** After this, an ended link still without a result means the provider gives none: the owner may ask for another. */
const LINK_WAIT_MS = 5 * 60_000

const linkEnd = (outcome: AttemptOutcome): number => outcome.expiresAt ? Date.parse(outcome.expiresAt) : NaN

/** The attempt may be left to choose another plan; with a payment at the bank it may not. Billing has the last word. */
export const canLeaveAttempt = (outcome: AttemptOutcome, now: number = Date.now()): boolean => {
  if (outcome.status === 'UNKNOWN') {return true}
  if (outcome.status !== 'CREATED') {return false}
  return waitingStep(outcome, now) === 'PAY' || now >= linkEnd(outcome) + LINK_WAIT_MS
}

/** Refused, but the payment page lets the buyer try again on the same link. */
export const isRefusedAttempt = (status: string | null | undefined): status is RefusedStatus => status === 'DECLINED' || status === 'ERROR'

/** A refused attempt can still end up paid while its link lives. */
export const isRetryable = (outcome: AttemptOutcome, now: number = Date.now()): boolean =>
  isRefusedAttempt(outcome.status) && now < linkEnd(outcome) + LINK_GRACE_MS

/** Next moment the screen changes by the clock alone. Null when there is none ahead. */
export const nextLinkChange = (outcome: AttemptOutcome, now: number = Date.now()): number | null =>
  [0, LINK_GRACE_MS, LINK_WAIT_MS].map(ms => linkEnd(outcome) + ms).find(at => at > now) ?? null

/** An answer asked before the one already on screen (they may take 75 s) must not undo it. */
export const isStaleAnswer = (current: string, next: string): boolean => {
  // Billing knows a transaction: the link never goes back to "not paid yet".
  if (next === 'CREATED') {return current !== 'CREATED'}
  if (current === 'APPROVED') {return next !== 'APPROVED' && next !== 'VOIDED'}
  if (isRefusedAttempt(current)) {return false}
  return isFinalAttempt(current) && !isFinalAttempt(next)
}

export const failedPaymentMessage = (status: string): string => {
  switch (status) {
    case 'EXPIRED': return 'El enlace de pago venció sin registrar un pago. Elige tu plan de nuevo.'
    case 'DECLINED': return 'El pago fue rechazado. Inténtalo de nuevo o usa otro medio de pago.'
    case 'VOIDED': return 'El pago fue anulado. Puedes intentarlo de nuevo.'
    default: return 'El pago no se completó. Puedes intentarlo de nuevo.'
  }
}

/** Fast while the buyer is likely paying, then slower; it never stops while the bank may still answer. */
export const pollDelay = (waitedMs: number): number => waitedMs < 15 * 60_000 ? 5_000 : waitedMs < 60 * 60_000 ? 30_000 : 180_000

/**
 * How the attempt is followed. UNKNOWN: billing closed it and only support can settle it, so no timer;
 * it is asked again when the owner comes back or presses the button.
 */
export type AttemptTracking = 'NONE' | 'TIMED' | 'SLOW' | 'ON_RETURN'

/** SLOW: refused, waiting for a possible retry on the same link. */
export const SLOW_POLL_MS = 30_000

export const attemptTracking = (outcome: AttemptOutcome | null, now: number = Date.now()): AttemptTracking => {
  if (outcome && isRetryable(outcome, now)) {return 'SLOW'}
  if (!outcome || isFinalAttempt(outcome.status)) {return 'NONE'}
  return outcome.status === 'UNKNOWN' ? 'ON_RETURN' : 'TIMED'
}

/** A new checkout is never offered while a payment is in flight or already charged without renewal. */
export const canStartCheckout = (phase: PaymentPhase): boolean => phase !== 'WAITING' && phase !== 'PENDING_RENEWAL'

export const pendingRenewalMessage = (outcome: AttemptOutcome | null): string => {
  const detail = outcome?.renewalError?.trim()
  return `Recibimos tu pago, pero el plan aún no se activa. No pagues de nuevo: reintenta la verificación.${detail ? ` Detalle: ${detail}` : ''}`
}

/** The store never activated its license: nothing chosen yet (first visit to /plans). */
export const needsPlanChoice = (status: Pick<LicenseStatus, 'licensing' | 'enrolled' | 'state'> | null | undefined): boolean =>
  status?.licensing === 'ENABLED' && (!status.enrolled || status.state === 'BLOCKED_NO_LICENSE')

/** Nothing chosen and the server enforces it: it only accepts choosing a plan and finishing what was left open. */
const lacksPlan = (status: LicenseStatus | null | undefined): boolean =>
  Boolean(status?.salesBlocked) && needsPlanChoice(status)

/** The store cannot be used until a plan is chosen. Not while something is open: it must be charged and closed first. */
export const mustChoosePlan = (status: LicenseStatus | null | undefined): boolean =>
  lacksPlan(status) && !status?.openWork

export const finishingOpenWork = (status: LicenseStatus | null | undefined): boolean =>
  lacksPlan(status) && Boolean(status?.openWork)

/** The license is read again while the app stays open: a trial may end mid-shift. */
export const LICENSE_POLL_MS = 5 * 60_000
/** Without a plan somebody is waiting for it, maybe on another device. */
export const LICENSE_WAITING_POLL_MS = 15_000
export const licensePollMs = (status: LicenseStatus | null | undefined): number =>
  lacksPlan(status) ? LICENSE_WAITING_POLL_MS : LICENSE_POLL_MS

/** It had a plan or trial and it ended: only what was open may be finished. Without internet to verify is another case. */
export const planEnded = (status: LicenseStatus | null | undefined): boolean =>
  Boolean(status?.salesBlocked) && !needsPlanChoice(status) && status?.state !== 'LICENSE_UNVERIFIED'

/** Whole days left of a trial nobody has paid for yet; null when there is nothing to announce. */
export const trialDaysLeft = (status: LicenseStatus | null | undefined, now: Date): number | null => {
  if (status?.licensing !== 'ENABLED' || status.state !== 'TRIALING') {return null}
  if (status.coverageEndsAt && Date.parse(status.coverageEndsAt) > now.getTime()) {return null}
  const left = daysLeft(status.entitledUntil, now)
  return left ? left : null
}

export const trialNotice = (left: number): string => `Te ${left === 1 ? 'queda' : 'quedan'} ${plural(left, 'día', 'días')} de prueba gratis`

const DAYS_PER_MONTH = 365 / 12

/** Round amount (pesos, hundreds) strictly above the average daily cost: «menos de $1.000 al día». Null when unknown. */
export const dailyCostCeiling = (plan: Pick<LicensePlanPrice, 'amountCents' | 'intervalUnit' | 'intervalCount'>): number | null => {
  if (plan.intervalUnit !== 'MONTH' || plan.intervalCount < 1 || plan.amountCents <= 0) {return null}
  const daily = plan.amountCents / 100 / (plan.intervalCount * DAYS_PER_MONTH)
  return (Math.floor(daily / 100) + 1) * 100
}

/** Price with the largest saving; it is the one highlighted. Null when no price saves anything. */
export const featuredPlan = (plans: LicensePlanPrice[]): LicensePlanPrice | null =>
  plans.reduce<LicensePlanPrice | null>((best, plan) =>
    (plan.savingsCents ?? 0) > (best?.savingsCents ?? 0) ? plan : best, null)

/** Checkout attempt kept across reloads and pages, so a charge in flight never offers a second payment. */
export interface StoredAttempt {
  id: string
  startedAt: number
  url: string | null
  expiresAt?: string | null
  /** Last known result, so a reload never offers to pay a link the bank already has. A refused one does not block the plans. */
  status?: KnownStatus
}

export type KnownStatus = RefusedStatus | 'PENDING' | 'APPROVED' | 'UNKNOWN'

/** Undefined for CREATED (nothing known yet) and for the states that are not kept. */
export const knownStatus = (status: string | null | undefined): KnownStatus | undefined =>
  isRefusedAttempt(status) || status === 'PENDING' || status === 'APPROVED' || status === 'UNKNOWN' ? status : undefined

const ATTEMPT_MAX_AGE_MS = DAY_MS
const attemptKey = (idStore: string): string => `pos:license-attempt:${idStore}`

export const readStoredAttempt = (idStore: string, now: number = Date.now()): StoredAttempt | null => {
  try {
    const value = JSON.parse(window.localStorage.getItem(attemptKey(idStore)) ?? 'null') as Partial<StoredAttempt> | null
    if (!value || typeof value.id !== 'string' || typeof value.startedAt !== 'number') {return null}
    if (now - value.startedAt > ATTEMPT_MAX_AGE_MS) {return null}
    const url = typeof value.url === 'string' && /^https?:\/\//.test(value.url) ? value.url : null
    const expiresAt = typeof value.expiresAt === 'string' ? value.expiresAt : null
    return { id: value.id, startedAt: value.startedAt, url, expiresAt, status: knownStatus(value.status) }
  } catch {
    return null
  }
}

/** Shared by every tab of the store: a newer attempt of another tab is never overwritten. */
export const storeAttempt = (idStore: string, attempt: StoredAttempt): void => {
  const saved = readStoredAttempt(idStore)
  if (saved && saved.id !== attempt.id && saved.startedAt > attempt.startedAt) {return}
  try {
    window.localStorage.setItem(attemptKey(idStore), JSON.stringify(attempt))
  } catch { /* storage unavailable: the attempt lives only in memory */ }
}

/** Removes only that attempt, never the one another tab started meanwhile. */
export const dropStoredAttempt = (idStore: string, attemptId: string): void => {
  if (readStoredAttempt(idStore)?.id !== attemptId) {return}
  try {
    window.localStorage.removeItem(attemptKey(idStore))
  } catch { /* storage unavailable: the attempt lives only in memory */ }
}
