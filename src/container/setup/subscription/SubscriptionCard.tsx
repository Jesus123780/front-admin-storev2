'use client'

import Link from 'next/link'
import {
  Button, getGlobalStyle, Icon
} from 'pkg-components'

import { PaymentProgress } from './PaymentProgress'
import { formatPrice as price, TONE_ICON } from './presentation'
import { intervalSuffix } from './subscription'
import styles from './SubscriptionCard.module.css'
import { useSubscription } from './useSubscription'

interface Props {
  idStore: string
  isOwner: boolean
}

/**
 * Subscription of the store inside /setup: free trial activation (owner + Google), plan choice and
 * payment in the provider page. Amounts and states always come from billing through the backend.
 */
export const SubscriptionCard = ({ idStore, isOwner }: Props) => {
  const {
    status, view, plans, plansLoading, plansError, wantsPlans, activating, activate, payingPrice, pay, canPay, payment
  } = useSubscription({ idStore, isOwner })

  if (!status || status.licensing !== 'ENABLED' || !view) {return null}
  const tone = TONE_ICON[view.tone] ?? TONE_ICON.info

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
                    disabled={!canPay}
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

      <Link className={styles.link} href='/planes'>{view.canActivate ? 'Ver planes y precios' : 'Ver mi plan'}</Link>

      <PaymentProgress payment={payment} />
    </section>
  )
}
