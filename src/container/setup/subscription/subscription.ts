import { getDateFormatter } from 'npm-pkg-hook'
export interface LicenseStatus {
  licensing: 'ENABLED' | 'DISABLED' | string
  mode: string
  enrolled: boolean
  state: string
  commercialAllowed: boolean
  salesBlocked: boolean
  message: string | null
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

const DAY_MS = 86_400_000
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
    case 'LICENSE_UNVERIFIED':
      return {
        tone: 'warning',
        eyebrow: 'Sin verificar',
        title: 'Conecta este equipo a internet',
        body: status.message ?? 'No pudimos verificar tu suscripción. No es un cobro pendiente.',
        canActivate: false,
        showPlans: false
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
  /** null unless APPROVED; true once the store may sell again; false when the license refresh failed. */
  licenseRenewed?: boolean | null
  renewalError?: string | null
}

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

/** A new checkout is never offered while a payment is in flight or already charged without renewal. */
export const canStartCheckout = (phase: PaymentPhase): boolean => phase !== 'WAITING' && phase !== 'PENDING_RENEWAL'

export const pendingRenewalMessage = (outcome: AttemptOutcome | null): string => {
  const detail = outcome?.renewalError?.trim()
  return `Recibimos tu pago, pero el plan aún no se activa. No pagues de nuevo: reintenta la verificación.${detail ? ` Detalle: ${detail}` : ''}`
}

/** The store never activated its license: nothing chosen yet (first visit to /plans). */
export const needsPlanChoice = (status: Pick<LicenseStatus, 'licensing' | 'enrolled' | 'state'> | null | undefined): boolean =>
  status?.licensing === 'ENABLED' && (!status.enrolled || status.state === 'BLOCKED_NO_LICENSE')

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
}

const ATTEMPT_MAX_AGE_MS = DAY_MS
const attemptKey = (idStore: string): string => `pos:license-attempt:${idStore}`

export const readStoredAttempt = (idStore: string, now: number = Date.now()): StoredAttempt | null => {
  try {
    const value = JSON.parse(window.localStorage.getItem(attemptKey(idStore)) ?? 'null') as Partial<StoredAttempt> | null
    if (!value || typeof value.id !== 'string' || typeof value.startedAt !== 'number') {return null}
    if (now - value.startedAt > ATTEMPT_MAX_AGE_MS) {return null}
    const url = typeof value.url === 'string' && /^https?:\/\//.test(value.url) ? value.url : null
    return { id: value.id, startedAt: value.startedAt, url }
  } catch {
    return null
  }
}

export const storeAttempt = (idStore: string, attempt: StoredAttempt | null): void => {
  try {
    if (attempt) {window.localStorage.setItem(attemptKey(idStore), JSON.stringify(attempt))}
    else {window.localStorage.removeItem(attemptKey(idStore))}
  } catch { /* storage unavailable: the attempt lives only in memory */ }
}
