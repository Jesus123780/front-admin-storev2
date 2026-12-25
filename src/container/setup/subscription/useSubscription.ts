import {
 useLazyQuery, useMutation, useQuery 
} from '@apollo/client'
import {
  useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import { completeBrokerLicenseEnrollment } from '../../../utils/session/accountLinks'
import { requestLicenseEnrollIdentity } from '../../../utils/session/identityBroker'
import {
  LICENSE_CHECKOUT_ATTEMPT, LICENSE_PLANS, LICENSE_STATUS, START_LICENSE_CHECKOUT
} from '../queries'
import {
  type AttemptOutcome, attemptTracking, canLeaveAttempt, canStartCheckout, checkoutOpening, describeSubscription, dropStoredAttempt, isFinalAttempt,
  isRefusedAttempt, isRetryable, isStaleAnswer, isUnknownAttempt, knownStatus, type LicensePlanPrice, type LicenseStatus, nextLinkChange, type PaymentPhase, paymentPhase,
  pendingRenewalMessage, pollDelay, readStoredAttempt, SLOW_POLL_MS, sortPlans, storeAttempt, type StoredAttempt, TRIAL_DAYS
} from './subscription'

/** Answer to «Ya pagué, verificar» when nothing changed. */
export type CheckAnswer = { kind: 'NOT_YET', status: string } | { kind: 'NO_ANSWER', reason: string | null }

/** What the owner left to choose another plan: an unpaid link, or a payment nobody could confirm. */
export type ReleasedAttempt = 'LINK' | 'UNCONFIRMED'

const newIdempotencyKey = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

interface Options {
  idStore: string
  isOwner: boolean
  /** /plans shows the prices before the trial is activated. */
  alwaysLoadPlans?: boolean
}

/** License state, trial activation and plan payment of the store. Shared by /setup and /plans. */
export const useSubscription = ({ idStore, isOwner, alwaysLoadPlans = false }: Options) => {
  const { sendNotification } = useContext(Context)
  const { data, error: statusError, refetch } = useQuery<{ licenseStatus: LicenseStatus }>(LICENSE_STATUS, { fetchPolicy: 'network-only' })
  const status = data?.licenseStatus
  const view = useMemo(() => (status ? describeSubscription(status, new Date()) : null), [status])
  const wantsPlans = Boolean(isOwner && status?.licensing === 'ENABLED' && (alwaysLoadPlans || view?.showPlans))
  const { data: plansData, loading: plansLoading, error: plansError } = useQuery<{ licensePlans: LicensePlanPrice[] }>(LICENSE_PLANS, {
    skip: !wantsPlans, fetchPolicy: 'cache-and-network'
  })
  const plans = useMemo(() => sortPlans(plansData?.licensePlans ?? []), [plansData])

  const [startCheckout] = useMutation<{ startLicenseCheckout: { attemptId: string, expiresAt: string, url: string | null, instructions: string | null } }>(START_LICENSE_CHECKOUT)
  const [readAttempt] = useLazyQuery<{ licenseCheckoutAttempt: AttemptOutcome }>(LICENSE_CHECKOUT_ATTEMPT, { fetchPolicy: 'network-only' })

  const [activating, setActivating] = useState(false)
  const [payingPrice, setPayingPrice] = useState<string | null>(null)
  const [attempt, setAttempt] = useState<StoredAttempt | null>(null)
  const [outcome, setOutcome] = useState<AttemptOutcome | null>(null)
  /** Attempt being verified: one left behind never blocks the button of the next. */
  const [verifyingId, setVerifyingId] = useState<string | null>(null)
  const verifying = attempt !== null && verifyingId === attempt.id
  /** The browser blocked the payment page: the buyer has to open it from the link. */
  const [popupBlocked, setPopupBlocked] = useState(false)
  const [answer, setAnswer] = useState<CheckAnswer | null>(null)
  const [released, setReleased] = useState<ReleasedAttempt | null>(null)
  /** Attempt on screen, readable by answers that arrive late (up to 75 s): the ones of another attempt are ignored. */
  const live = useRef<{ id: string, status: string, expiresAt?: string | null, announced: PaymentPhase | null } | null>(null)
  const phase = paymentPhase(attempt ? outcome : null)
  const offersPlans = Boolean(view?.showPlans || (alwaysLoadPlans && view?.canActivate))

  const opening = checkoutOpening(typeof window === 'undefined' ? undefined : window as unknown as Parameters<typeof checkoutOpening>[0])

  const copyCheckoutUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      sendNotification({ title: 'Enlace copiado', description: 'Pégalo en tu navegador para pagar.', backgroundColor: 'success' })
    } catch {
      sendNotification({ title: 'No se pudo copiar', description: 'Selecciona el enlace y cópialo manualmente.', backgroundColor: 'warning' })
    }
  }

  const notifyError = (title: string, error: unknown) => {
    sendNotification({ title, description: error instanceof Error ? error.message : 'Inténtalo de nuevo.', backgroundColor: 'error' })
  }

  const track = (next: StoredAttempt) => {
    const status = next.status ?? 'CREATED'
    live.current = { id: next.id, status, expiresAt: next.expiresAt, announced: null }
    setAnswer(null)
    setReleased(null)
    setOutcome({ status, expiresAt: next.expiresAt })
    setAttempt(next)
  }

  const forgetAttempt = (attemptId: string) => {
    dropStoredAttempt(idStore, attemptId)
    if (live.current?.id !== attemptId) {return}
    live.current = null
    setAttempt(null)
    setOutcome(null)
    setAnswer(null)
  }

  /** Applies an answer of billing, from the poller or the button. False when it is no longer about the attempt on screen. */
  const settle = (attemptId: string, next: AttemptOutcome): boolean => {
    const current = live.current
    if (current?.id !== attemptId) {return false}
    if (isUnknownAttempt(next.status)) {
      forgetAttempt(attemptId)
      return true
    }
    if (isStaleAnswer(current.status, next.status)) {return false}
    current.status = next.status
    setOutcome({ ...next, expiresAt: next.expiresAt ?? current.expiresAt })
    setAnswer(previous => previous?.kind === 'NOT_YET' && previous.status === next.status ? previous : null)
    if (next.status !== 'APPROVED') {return true}
    void refetch().catch(() => null)
    const reached = paymentPhase(next)
    if (current.announced === reached) {return true}
    current.announced = reached
    if (reached === 'ACTIVE') {
      sendNotification({ title: 'Pago aprobado', description: 'Tu plan quedó activo.', backgroundColor: 'success' })
    } else {
      sendNotification({ title: 'Pago recibido, plan sin activar', description: pendingRenewalMessage(next), backgroundColor: 'warning' })
    }
    return true
  }

  /** Links the store and starts its trial. Resolves to the resulting status, null when it failed. */
  const activate = async (options: { silent?: boolean } = {}): Promise<LicenseStatus | null> => {
    if (activating) {return null}
    setActivating(true)
    try {
      const result = await requestLicenseEnrollIdentity(idStore)
      await completeBrokerLicenseEnrollment(result.transactionId, result.assertion)
      const next = (await refetch()).data?.licenseStatus ?? null
      if (options.silent && next?.enrolled) {return next}
      if (next?.state === 'TRIALING') {
        sendNotification({ title: 'Prueba gratis activada', description: `Tienes ${TRIAL_DAYS} días con todas las funciones.`, backgroundColor: 'success' })
      } else {
        sendNotification({ title: 'Comercio vinculado', description: next?.message ?? 'Revisa el estado de tu plan.', backgroundColor: 'warning' })
      }
      return next
    } catch (error) {
      notifyError('No se pudo activar la prueba', error)
      return null
    } finally {
      setActivating(false)
    }
  }

  /** Asks for the result now. Resolves to the state, null when there was no answer about the attempt on screen. */
  const check = async (attemptId: string): Promise<AttemptOutcome | null> => {
    if (verifyingId === attemptId) {return null}
    setVerifyingId(attemptId)
    setAnswer(null)
    try {
      const result = await readAttempt({ variables: { attemptId } }).catch(() => null)
      const next = result?.data?.licenseCheckoutAttempt ?? null
      if (!next) {
        // errorPolicy 'all': a rejected query resolves with `error` and no data.
        if (live.current?.id === attemptId) {setAnswer({ kind: 'NO_ANSWER', reason: result?.error?.graphQLErrors?.[0]?.message ?? null })}
        return null
      }
      if (!settle(attemptId, next)) {return null}
      if (isUnknownAttempt(next.status)) {
        sendNotification({ title: 'No encontramos ese pago', description: 'Ya puedes elegir un plan y pagar.', backgroundColor: 'warning' })
      } else if (!isFinalAttempt(next.status)) {setAnswer({ kind: 'NOT_YET', status: next.status })}
      return next
    } finally {
      setVerifyingId(current => current === attemptId ? null : current)
    }
  }

  /**
   * Leaves an unpaid link, or a payment billing gave up confirming. Checked first: with a payment at the bank, or a
   * link that just ended, billing refuses another one and the owner would lose track of this.
   */
  const chooseAnother = async (attemptId: string): Promise<void> => {
    const shown = live.current?.status
    const current = await check(attemptId)
    // Changed since the click: the owner has to read the new state before deciding.
    if (!current || current.status !== shown) {return}
    if (!canLeaveAttempt(current)) {return}
    forgetAttempt(attemptId)
    setReleased(current.status === 'UNKNOWN' ? 'UNCONFIRMED' : 'LINK')
  }

  // Latest callbacks for the poller, so a re-render never restarts it.
  const latest = useRef({ readAttempt, settle, check })
  useEffect(() => { latest.current = { readAttempt, settle, check } })

  // Reload or page change with a payment in flight: resume it instead of offering to pay again.
  useEffect(() => {
    const stored = isOwner && idStore ? readStoredAttempt(idStore) : null
    if (!stored) {return}
    if (isRefusedAttempt(stored.status) && !isRetryable({ status: stored.status, expiresAt: stored.expiresAt })) {
      dropStoredAttempt(idStore, stored.id)
      return
    }
    track(stored)
    // These two are not polled by time: ask once, the result may have changed since.
    if (stored.status === 'APPROVED' || stored.status === 'UNKNOWN') {void latest.current.check(stored.id)}
  }, [idStore, isOwner])

  // The end of the link changes what is offered even when billing keeps answering the same.
  const [clock, setClock] = useState(0)
  useEffect(() => {
    const change = attempt && outcome ? nextLinkChange(outcome) : null
    if (change === null) {return undefined}
    const timer = setTimeout(() => { setClock(value => value + 1) }, Math.min(change - Date.now(), 86_400_000))
    return () => { clearTimeout(timer) }
  }, [attempt, outcome, clock])

  const tracking = attemptTracking(attempt ? outcome : null)
  const refused = tracking === 'SLOW' && isRefusedAttempt(outcome?.status) ? outcome.status : undefined
  const settled = phase === 'ACTIVE' || (phase === 'FAILED' && !refused)
  const known = knownStatus(outcome?.status)
  useEffect(() => {
    if (!attempt) {return}
    if (settled) {dropStoredAttempt(idStore, attempt.id)}
    else {storeAttempt(idStore, { ...attempt, status: known })}
  }, [attempt, idStore, settled, known, phase])

  // Follows the attempt until a final state, whoever learns it (the provider page reports back to billing, never to the POS).
  useEffect(() => {
    if (!attempt || tracking === 'NONE') {return undefined}
    let stopped = false
    let asking = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      if (stopped || tracking === 'ON_RETURN') {return}
      timer = setTimeout(() => { void tick() }, tracking === 'SLOW' ? SLOW_POLL_MS : pollDelay(Date.now() - attempt.startedAt))
    }
    // One question at a time: billing may take a minute to wake up.
    const tick = async (): Promise<void> => {
      if (stopped || asking) {return}
      asking = true
      const result = await latest.current.readAttempt({ variables: { attemptId: attempt.id } }).catch(() => null)
      asking = false
      const next = result?.data?.licenseCheckoutAttempt ?? null
      if (stopped) {return}
      if (next) {latest.current.settle(attempt.id, next)}
      schedule()
    }
    // Back from the payment page: ask right away.
    const onVisible = () => { if (document.visibilityState === 'visible') {void tick()} }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    // Resumed attempts may already be settled.
    if (tracking !== 'ON_RETURN' && Date.now() - attempt.startedAt > pollDelay(0)) {void tick()} else {schedule()}
    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [attempt, tracking])

  /** Must be called straight from the click (popup blockers). */
  const pay = async (plan: LicensePlanPrice) => {
    if (payingPrice || !canStartCheckout(phase)) {return}
    // Another tab may have a payment in flight. A refused one is replaced (billing checks it first).
    const inFlight = readStoredAttempt(idStore)
    if (inFlight && !isRefusedAttempt(inFlight.status)) {
      track(inFlight)
      return
    }
    await openCheckout(plan)
  }

  /**
   * First visit choosing a paid price: links the store (billing requires it, and it starts the trial) and
   * goes on to the payment of that price. The click was spent on the Google window, so the browser may
   * block this one; the link of PaymentProgress is then the way in.
   */
  const activateAndPay = async (plan: LicensePlanPrice) => {
    if (payingPrice || activating) {return}
    setPayingPrice(plan.priceId)
    try {
      const next = await activate({ silent: true })
      if (!next?.enrolled || !describeSubscription(next, new Date()).showPlans) {return}
      const inFlight = readStoredAttempt(idStore)
      if (inFlight) {
        // Only an attempt billing does not know or refused may be replaced; otherwise it could be charged twice.
        const result = await readAttempt({ variables: { attemptId: inFlight.id } }).catch(() => null)
        const current = result?.data?.licenseCheckoutAttempt
        if (isUnknownAttempt(current?.status)) {forgetAttempt(inFlight.id)}
        else if (!isRefusedAttempt(current?.status ?? inFlight.status)) {
          track(isRefusedAttempt(inFlight.status) ? { ...inFlight, status: undefined } : inFlight)
          if (current) {settle(inFlight.id, current)}
          return
        }
      }
      await openCheckout(plan)
    } finally {
      setPayingPrice(null)
    }
  }

  const openCheckout = async (plan: LicensePlanPrice) => {
    // Web: opened synchronously so popup blockers allow it; navigated once billing returns the page.
    // Desktop: no blank popup; the main process sends the checkout URL to the system browser (see checkoutOpening).
    const popup = opening === 'POPUP' && typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null
    setPopupBlocked(opening === 'POPUP' && !popup)
    setPayingPrice(plan.priceId)
    try {
      const result = await startCheckout({ variables: { priceId: plan.priceId, idempotencyKey: newIdempotencyKey() } })
      // errorPolicy 'all' (apolloClient.ts): a rejected mutation RESOLVES with { errors, data: null }.
      const refusal = result.errors?.find(Boolean)
      const checkout = result.data?.startLicenseCheckout
      if (refusal || !checkout) {throw new Error(refusal?.message || 'El servicio de pagos no respondió. Inténtalo de nuevo.')}
      const created: StoredAttempt = { id: checkout.attemptId, startedAt: Date.now(), url: checkout.url, expiresAt: checkout.expiresAt }
      // Before the page opens, not in an effect: the owner may have left this screen while billing answered.
      storeAttempt(idStore, created)
      track(created)
      if (checkout.url) {
        if (popup) {
          popup.opener = null
          popup.location.replace(checkout.url)
        } else if (opening === 'EXTERNAL') {
          window.open(checkout.url, '_blank', 'noopener,noreferrer')
        }
      } else {
        popup?.close()
      }
    } catch (error) {
      popup?.close()
      notifyError('No se pudo iniciar el pago', error)
      // The refusal may mean an earlier payment was just credited.
      void refetch().catch(() => null)
    } finally {
      setPayingPrice(null)
    }
  }

  return {
    status, statusError, view, plans, plansLoading, plansError, wantsPlans,
    activating, activate,
    payingPrice, pay, activateAndPay, canPay: payingPrice === null && canStartCheckout(phase),
    payment: { attempt, outcome, phase, opening, popupBlocked, verifying, answer, released: offersPlans ? released : null, check, chooseAnother, copyCheckoutUrl }
  }
}

export type SubscriptionPayment = ReturnType<typeof useSubscription>['payment']
