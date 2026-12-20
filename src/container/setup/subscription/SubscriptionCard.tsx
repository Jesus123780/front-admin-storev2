'use client'

import {
 useLazyQuery, useMutation, useQuery 
} from '@apollo/client'
import {
  Button, getGlobalStyle, Icon, numberFormat
} from 'pkg-components'
import {
  useContext, useEffect, useMemo, useState
} from 'react'

import { Context } from '../../../context/Context'
import { completeBrokerLicenseEnrollment } from '../../../utils/session/accountLinks'
import { requestLicenseEnrollIdentity } from '../../../utils/session/identityBroker'
import {
  LICENSE_CHECKOUT_ATTEMPT, LICENSE_PLANS, LICENSE_STATUS, START_LICENSE_CHECKOUT
} from '../queries'
import {
  type AttemptOutcome, canStartCheckout, checkoutOpening, describeSubscription, intervalSuffix, isFinalAttempt,   type LicensePlanPrice, type LicenseStatus,
paymentPhase, pendingRenewalMessage,
sortPlans
} from './subscription'
import styles from './SubscriptionCard.module.css'

const POLL_MS = 5_000
const POLL_LIMIT_MS = 15 * 60_000

const TONE_ICON: Record<string, { icon: string, color: string }> = {
  info: { icon: 'IconCalendar', color: '--color-primary-red' },
  success: { icon: 'IconMiniCheck', color: '--color-feedback-success-dark' },
  warning: { icon: 'IconWarning', color: '--color-feedback-warning-dark' },
  danger: { icon: 'IconWarning', color: '--color-feedback-error-dark' }
}

const price = (cents: number): string => `$${numberFormat(Math.round(cents) / 100)}`

const newIdempotencyKey = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

interface Props {
  idStore: string
  isOwner: boolean
}

/**
 * Subscription of the store inside /setup: free trial activation (owner + Google), plan choice and
 * payment in the provider page. Amounts and states always come from billing through the backend.
 */
export const SubscriptionCard = ({ idStore, isOwner }: Props) => {
  const { sendNotification } = useContext(Context)
  const { data, refetch } = useQuery<{ licenseStatus: LicenseStatus }>(LICENSE_STATUS, { fetchPolicy: 'network-only' })
  const status = data?.licenseStatus
  const view = useMemo(() => (status ? describeSubscription(status, new Date()) : null), [status])
  const wantsPlans = Boolean(isOwner && status?.licensing === 'ENABLED' && view?.showPlans)
  const { data: plansData, loading: plansLoading, error: plansError } = useQuery<{ licensePlans: LicensePlanPrice[] }>(LICENSE_PLANS, {
    skip: !wantsPlans, fetchPolicy: 'cache-and-network'
  })
  const plans = useMemo(() => sortPlans(plansData?.licensePlans ?? []), [plansData])

  const [startCheckout] = useMutation<{ startLicenseCheckout: { attemptId: string, url: string | null, instructions: string | null } }>(START_LICENSE_CHECKOUT)
  const [readAttempt] = useLazyQuery<{ licenseCheckoutAttempt: AttemptOutcome }>(LICENSE_CHECKOUT_ATTEMPT, { fetchPolicy: 'network-only' })

  const [activating, setActivating] = useState(false)
  const [payingPrice, setPayingPrice] = useState<string | null>(null)
  const [attempt, setAttempt] = useState<{ id: string, startedAt: number, url: string | null } | null>(null)
  const [outcome, setOutcome] = useState<AttemptOutcome | null>(null)
  const [verifying, setVerifying] = useState(false)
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

  const activate = async () => {
    if (activating) {return}
    setActivating(true)
    try {
      const result = await requestLicenseEnrollIdentity(idStore)
      await completeBrokerLicenseEnrollment(result.transactionId, result.assertion)
      await refetch()
      sendNotification({ title: 'Prueba gratis activada', description: 'Tienes 5 días con todas las funciones.', backgroundColor: 'success' })
    } catch (error) {
      notifyError('No se pudo activar la prueba', error)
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
      if (next) {setOutcome(next)}
      if (next?.status === 'APPROVED') {await refetch().catch(() => null)}
    } finally {
      setVerifying(false)
    }
  }

  // Polls the attempt until a final state (the provider page reports back to billing, never to the POS).
  useEffect(() => {
    if (!attempt) {return undefined}
    let stopped = false
    const timer = setInterval(() => {
      if (stopped || Date.now() - attempt.startedAt > POLL_LIMIT_MS) {
        clearInterval(timer)
        return
      }
      void readAttempt({ variables: { attemptId: attempt.id } }).catch(() => null).then(result => {
        const next = result?.data?.licenseCheckoutAttempt ?? null
        if (stopped || !next) {return}
        setOutcome(next)
        if (!isFinalAttempt(next.status)) {return}
        stopped = true
        clearInterval(timer)
        if (next.status !== 'APPROVED') {return}
        void refetch()
        if (paymentPhase(next) === 'ACTIVE') {
          sendNotification({ title: 'Pago aprobado', description: 'Tu plan quedó activo.', backgroundColor: 'success' })
        } else {
          sendNotification({ title: 'Pago recibido, plan sin activar', description: pendingRenewalMessage(next), backgroundColor: 'warning' })
        }
      })
    }, POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [attempt, readAttempt, refetch, sendNotification])

  const pay = async (plan: LicensePlanPrice) => {
    if (payingPrice || !canStartCheckout(phase)) {return}
    // Web: opened synchronously so popup blockers allow it; navigated once billing returns the page.
    // Desktop: no blank popup; the main process sends the checkout URL to the system browser (see checkoutOpening).
    const popup = opening === 'POPUP' && typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null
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
        } else {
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

  if (!status || status.licensing !== 'ENABLED' || !view) {return null}
  const tone = TONE_ICON[view.tone] ?? TONE_ICON.info
  const waiting = attempt !== null && phase === 'WAITING'

  return (
    <section aria-labelledby='setup-plan' className={`${styles.card} ${styles[`tone_${view.tone}`]}`}>
      <div className={styles.head}>
        <span aria-hidden='true' className={styles.tile}>
          <Icon color={getGlobalStyle(tone.color)} icon={tone.icon} size={20} />
        </span>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>{view.eyebrow}</p>
          <h2 className={styles.title} id='setup-plan'>{view.title}</h2>
          <p className={styles.body}>{view.body}</p>
        </div>
      </div>

      {view.canActivate && (isOwner
        ? (
          <div className={styles.actions}>
            <Button className={styles.cta} disabled={activating} primary type='button' onClick={() => { void activate() }}>
              {activating ? 'Esperando confirmación…' : 'Activar prueba gratis'}
            </Button>
            <p className={styles.hint}>Confirmas con tu cuenta de Google. Una sola prueba por comercio.</p>
          </div>
        )
        : <p className={styles.hint}>Pide al propietario que active la prueba gratis desde esta página.</p>)}

      {view.showPlans && !isOwner && (
        <p className={styles.hint}>Solo el propietario puede elegir el plan y pagar.</p>
      )}

      {wantsPlans && (
        <div className={styles.plans}>
          {plansLoading && plans.length === 0 && <p className={styles.hint}>Cargando planes…</p>}
          {plansError && plans.length === 0 && <p className={styles.hint}>No pudimos cargar los planes. Inténtalo más tarde.</p>}
          {!plansLoading && !plansError && plans.length === 0 && <p className={styles.hint}>Aún no hay planes publicados.</p>}
          {plans.length > 0 && (
            <ul aria-label='Planes disponibles' className={styles.plan_list}>
              {plans.map(plan => (
                <li className={`${styles.plan} ${plan.savingsCents ? styles.plan_best : ''}`} key={plan.priceId}>
                  <div className={styles.plan_head}>
                    <span className={styles.plan_name}>{plan.planName} · {plan.label}</span>
                    {plan.savingsCents ? <span className={styles.badge}>Ahorras {price(plan.savingsCents)}</span> : null}
                  </div>
                  <p className={styles.plan_price}>
                    <span className={styles.amount}>{price(plan.amountCents)}</span>
                    <span className={styles.suffix}>{intervalSuffix(plan)}</span>
                  </p>
                  {plan.intervalCount > 1 && (
                    <p className={styles.hint}>Equivale a {price(plan.monthlyEquivalentCents)} al mes</p>
                  )}
                  <Button
                    className={styles.cta}
                    disabled={payingPrice !== null || !canStartCheckout(phase)}
                    primary={Boolean(plan.savingsCents) || plans.length === 1}
                    type='button'
                    onClick={() => { void pay(plan) }}
                  >
                    {payingPrice === plan.priceId ? 'Abriendo pago…' : 'Elegir y pagar'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className={styles.hint}>Pagas en la página segura de la pasarela. Precios en pesos colombianos.</p>
        </div>
      )}

      {attempt && outcome && (
        <div aria-live='polite' className={styles.attempt} role='status'>
          {phase === 'ACTIVE' && <span>Pago aprobado. Tu plan quedó activo.</span>}
          {phase === 'FAILED' && <span>El pago no se completó. Puedes intentarlo de nuevo.</span>}
          {phase === 'PENDING_RENEWAL' && (
            <>
              <span>{pendingRenewalMessage(outcome)}</span>
              <button className={styles.link_button} disabled={verifying} type='button' onClick={() => { void check(attempt.id) }}>
                {verifying ? 'Verificando…' : 'Reintentar verificación'}
              </button>
            </>
          )}
          {waiting && (
            <>
              <span>Esperando la confirmación del pago…</span>
              {attempt.url && <a className={styles.link} href={attempt.url} rel='noopener noreferrer' target='_blank'>Abrir la página de pago</a>}
              {attempt.url && opening === 'EXTERNAL' && (
                <>
                  <span>Se abre en tu navegador. Si no aparece, copia el enlace:</span>
                  <code className={styles.checkout_url}>{attempt.url}</code>
                  <button className={styles.link_button} type='button' onClick={() => { if (attempt.url) {void copyCheckoutUrl(attempt.url)} }}>Copiar enlace de pago</button>
                </>
              )}
              <button className={styles.link_button} type='button' onClick={() => { void check(attempt.id) }}>Ya pagué, verificar</button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
