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
  type AttemptOutcome, canStartCheckout, checkoutOpening, describeSubscription, isFinalAttempt, isUnknownAttempt, type LicensePlanPrice, type LicenseStatus,
  paymentPhase, pendingRenewalMessage, readStoredAttempt, sortPlans, storeAttempt, type StoredAttempt, TRIAL_DAYS
} from './subscription'

const POLL_MS = 5_000
const POLL_LIMIT_MS = 15 * 60_000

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

  const [startCheckout] = useMutation<{ startLicenseCheckout: { attemptId: string, url: string | null, instructions: string | null } }>(START_LICENSE_CHECKOUT)
  const [readAttempt] = useLazyQuery<{ licenseCheckoutAttempt: AttemptOutcome }>(LICENSE_CHECKOUT_ATTEMPT, { fetchPolicy: 'network-only' })

  const [activating, setActivating] = useState(false)
  const [payingPrice, setPayingPrice] = useState<string | null>(null)
  const [attempt, setAttempt] = useState<StoredAttempt | null>(null)
  const [outcome, setOutcome] = useState<AttemptOutcome | null>(null)
  const [verifying, setVerifying] = useState(false)
  /** The browser blocked the payment page: the buyer has to open it from the link. */
  const [popupBlocked, setPopupBlocked] = useState(false)
  const phase = paymentPhase(outcome)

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

  const forgetAttempt = () => {
    storeAttempt(idStore, null)
    setAttempt(null)
    setOutcome(null)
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

  const check = async (attemptId: string): Promise<void> => {
    if (verifying) {return}
    setVerifying(true)
    try {
      const result = await readAttempt({ variables: { attemptId } }).catch(() => null)
      const next = result?.data?.licenseCheckoutAttempt ?? null
      if (isUnknownAttempt(next?.status)) {
        forgetAttempt()
        sendNotification({ title: 'No encontramos ese pago', description: 'Ya puedes elegir un plan y pagar.', backgroundColor: 'warning' })
        return
      }
      if (next) {setOutcome(next)}
      if (next?.status === 'APPROVED') {await refetch().catch(() => null)}
    } finally {
      setVerifying(false)
    }
  }

  const resume = (stored: StoredAttempt) => {
    setOutcome({ status: 'CREATED' })
    setAttempt(stored)
  }

  // Reload or page change with a payment in flight: resume it instead of offering to pay again.
  useEffect(() => {
    const stored = isOwner && idStore ? readStoredAttempt(idStore) : null
    if (stored) {resume(stored)}
  }, [idStore, isOwner])

  useEffect(() => {
    if (!attempt) {return}
    storeAttempt(idStore, phase === 'ACTIVE' || phase === 'FAILED' ? null : attempt)
  }, [attempt, idStore, phase])

  // Latest callbacks for the poller, so a re-render never restarts it.
  const latest = useRef({ readAttempt, refetch, sendNotification, forgetAttempt })
  useEffect(() => { latest.current = { readAttempt, refetch, sendNotification, forgetAttempt } })

  // Polls the attempt until a final state (the provider page reports back to billing, never to the POS).
  useEffect(() => {
    if (!attempt) {return undefined}
    let stopped = false
    const pollingSince = Date.now()
    const tick = async (): Promise<void> => {
      const result = await latest.current.readAttempt({ variables: { attemptId: attempt.id } }).catch(() => null)
      const next = result?.data?.licenseCheckoutAttempt ?? null
      if (stopped || !next) {return}
      if (isUnknownAttempt(next.status)) {
        stopped = true
        clearInterval(timer)
        latest.current.forgetAttempt()
        return
      }
      setOutcome(next)
      if (!isFinalAttempt(next.status)) {return}
      stopped = true
      clearInterval(timer)
      if (next.status !== 'APPROVED') {return}
      void latest.current.refetch().catch(() => null)
      if (paymentPhase(next) === 'ACTIVE') {
        latest.current.sendNotification({ title: 'Pago aprobado', description: 'Tu plan quedó activo.', backgroundColor: 'success' })
      } else {
        latest.current.sendNotification({ title: 'Pago recibido, plan sin activar', description: pendingRenewalMessage(next), backgroundColor: 'warning' })
      }
    }
    const timer = setInterval(() => {
      if (stopped || Date.now() - pollingSince > POLL_LIMIT_MS) {
        clearInterval(timer)
        return
      }
      void tick()
    }, POLL_MS)
    // Resumed attempts may already be settled.
    if (pollingSince - attempt.startedAt > POLL_MS) {void tick()}
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [attempt])

  /** Must be called straight from the click (popup blockers). */
  const pay = async (plan: LicensePlanPrice) => {
    if (payingPrice || !canStartCheckout(phase)) {return}
    // Another tab may have a payment in flight.
    const inFlight = readStoredAttempt(idStore)
    if (inFlight) {
      resume(inFlight)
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
        // Only an attempt billing does not know may be replaced; otherwise it could be charged twice.
        const known = await readAttempt({ variables: { attemptId: inFlight.id } }).catch(() => null)
        if (!isUnknownAttempt(known?.data?.licenseCheckoutAttempt?.status)) {
          resume(inFlight)
          return
        }
        forgetAttempt()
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
      const checkout = result.data?.startLicenseCheckout
      if (!checkout) {throw new Error('No se pudo iniciar el pago.')}
      setOutcome({ status: 'CREATED' })
      setAttempt({ id: checkout.attemptId, startedAt: Date.now(), url: checkout.url })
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
    } finally {
      setPayingPrice(null)
    }
  }

  return {
    status, statusError, view, plans, plansLoading, plansError, wantsPlans,
    activating, activate,
    payingPrice, pay, activateAndPay, canPay: payingPrice === null && canStartCheckout(phase),
    payment: { attempt, outcome, phase, opening, popupBlocked, verifying, check, copyCheckoutUrl }
  }
}

export type SubscriptionPayment = ReturnType<typeof useSubscription>['payment']
