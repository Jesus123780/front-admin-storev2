'use client'

import { useQuery } from '@apollo/client'
import { useRouter } from 'next/navigation'
import { useStore } from 'npm-pkg-hook'
import {
  Button, getGlobalStyle, Icon
} from 'pkg-components'

import { SupportContact } from '../../components/SupportContact'
import { useAccess } from '../../context/AccessContext'
import { STORE_SETUP_STATUS } from '../setup/queries'
import type { StoreSetupStatus } from '../setup/steps'
import { PaymentProgress } from '../setup/subscription/PaymentProgress'
import { formatPrice, TONE_ICON } from '../setup/subscription/presentation'
import {
  dailyCostCeiling, featuredPlan, hasPaidTerm, intervalSuffix, type LicensePlanPrice, mustChoosePlan, TRIAL_DAYS
} from '../setup/subscription/subscription'
import { useSubscription } from '../setup/subscription/useSubscription'
import styles from './PlansPage.module.css'
import { RenewalSection } from './RenewalSection'

/** The catalog sells one plan without limits (api_transactions docs/billing/POS-CATALOG.md). */
const INCLUDED = [
  'Ventas, caja y arqueos',
  'Mesas y pedidos',
  'Inventario y compras',
  'Clientes y reportes',
  'Cajas y empleados sin límite'
]

/**
 * Plans of the store. First visit: free trial next to the paid prices. Afterwards: current state of
 * the trial or plan, and the prices when there is something to pay.
 */
export const PlansPage = () => {
  const router = useRouter()
  const { isOwner } = useAccess()
  const [dataStore] = useStore()
  const idStore = String(dataStore?.idStore ?? '')
  const {
    status, statusError, view, plans, plansLoading, plansError, activating, activate, payingPrice, pay, activateAndPay, canPay, payment
  } = useSubscription({ idStore, isOwner: Boolean(isOwner), alwaysLoadPlans: true })
  const { data: setupData } = useQuery<{ storeSetupStatus: StoreSetupStatus }>(STORE_SETUP_STATUS, { fetchPolicy: 'cache-and-network' })

  const setup = setupData?.storeSetupStatus
  const nextPath = setup && (setup.requiredComplete || setup.dismissed) ? '/dashboard' : '/setup'

  if (!status || !view) {
    return (
      <section aria-busy={!statusError} className={styles.container}>
        <p className={styles.note} role='status'>
          {statusError ? 'No pudimos consultar tu plan. Comprueba la conexión y recarga la página.' : 'Cargando tu plan…'}
        </p>
        {statusError && <SupportContact topic='mi plan' />}
      </section>
    )
  }

  if (status.licensing !== 'ENABLED') {
    return (
      <section className={styles.container}>
        <h1 className={styles.title}>Planes</h1>
        <p className={styles.note}>Las suscripciones no están configuradas en este equipo. Puedes vender con normalidad.</p>
      </section>
    )
  }

  const firstTime = view.canActivate
  const mustChoose = mustChoosePlan(status)
  // Paid (or unverified) plan: there is nothing to choose, so prices without a button are not shown.
  const showPrices = firstTime || view.showPlans
  const tone = TONE_ICON[view.tone] ?? TONE_ICON.info
  const featured = featuredPlan(plans)
  const others = plans.filter(plan => plan !== featured)
  // Trial, highlighted price, the rest: the highlighted one stays in the middle.
  const ordered = featured ? [featured, ...others] : others

  const startTrial = async () => {
    const next = await activate()
    if (next?.state === 'TRIALING') {router.push(nextPath)}
  }

  const renderPlan = (plan: LicensePlanPrice) => {
    const isFeatured = plan === featured
    const daily = dailyCostCeiling(plan)
    return (
      <li className={`${styles.plan} ${isFeatured ? styles.plan_featured : ''}`} key={plan.priceId}>
        {isFeatured && <span className={styles.ribbon}>Mayor ahorro</span>}
        <h2 className={styles.plan_name}>{plan.label}</h2>
        <p className={styles.price}>
          <span className={styles.amount}>{formatPrice(plan.amountCents)}</span>
          <span className={styles.suffix}>{intervalSuffix(plan)}</span>
        </p>
        <div className={styles.details}>
          {daily !== null && <p>En promedio, menos de {formatPrice(daily * 100)} al día</p>}
          {plan.intervalCount > 1 && <p>Equivale a {formatPrice(plan.monthlyEquivalentCents)} al mes</p>}
          {plan.savingsCents ? <p className={styles.saving}>Ahorras {formatPrice(plan.savingsCents)} frente al pago mensual</p> : null}
        </div>
        {isOwner && firstTime && (
          <Button className={styles.cta} disabled={activating || payingPrice !== null} type='button' onClick={() => { void activateAndPay(plan) }}>
            {payingPrice === plan.priceId ? (activating ? 'Esperando confirmación…' : 'Abriendo pago…') : 'Elegir y pagar'}
          </Button>
        )}
        {isOwner && view.showPlans && (
          <Button className={styles.cta} disabled={!canPay} primary={isFeatured || plans.length === 1} type='button' onClick={() => { void pay(plan) }}>
            {payingPrice === plan.priceId ? 'Abriendo pago…' : 'Elegir y pagar'}
          </Button>
        )}
      </li>
    )
  }

  return (
    <section aria-labelledby='plans-title' className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title} id='plans-title'>{firstTime ? 'Elige cómo empezar' : 'Tu plan'}</h1>
        {firstTime && (
          <p className={styles.lead}>Un solo plan con todo incluido. Pruébalo gratis y paga solo si te sirve.{mustChoose && ' Elige una opción para empezar a usar tu comercio.'}</p>
        )}
      </header>

      {!firstTime && (
        <div className={`${styles.status} ${styles[`tone_${view.tone}`]}`}>
          <Icon color={getGlobalStyle(tone.color)} icon={tone.icon} size={24} />
          <div className={styles.status_copy}>
            <p className={styles.status_eyebrow}>{view.eyebrow}</p>
            <h2 className={styles.status_title}>{view.title}</h2>
            <p className={styles.note}>{view.body}</p>
          </div>
        </div>
      )}

      <PaymentProgress payment={payment} />

      {!isOwner && <p className={styles.note}>Solo el propietario puede activar la prueba, ver los precios y pagar.</p>}

      {isOwner && (
        <>
          {showPrices && <ul aria-label='Planes disponibles' className={styles.plans}>
            {firstTime && (
              <li className={styles.plan}>
                <h2 className={styles.plan_name}>Prueba gratis</h2>
                <p className={styles.price}>
                  <span className={styles.amount}>{formatPrice(0)}</span>
                  <span className={styles.suffix}>por {TRIAL_DAYS} días</span>
                </p>
                <div className={styles.details}>
                  <p>Todas las funciones, sin tarjeta</p>
                  <p>No se cobra nada al terminar: tú decides si continúas</p>
                </div>
                <Button className={styles.cta} disabled={activating || payingPrice !== null} primary type='button' onClick={() => { void startTrial() }}>
                  {activating && payingPrice === null ? 'Esperando confirmación…' : 'Empezar gratis'}
                </Button>
              </li>
            )}
            {ordered.map(renderPlan)}
          </ul>}

          {showPrices && plans.length === 0 && (
            <p className={styles.note} role='status'>
              {plansLoading ? 'Cargando precios…' : plansError ? 'No pudimos cargar los precios. Inténtalo más tarde.' : 'Aún no hay planes publicados.'}
            </p>
          )}

          <section aria-labelledby='plans-included' className={styles.included}>
            <h2 className={styles.included_title} id='plans-included'>Todo incluido, en la prueba y en el plan</h2>
            <ul className={styles.included_list}>
              {INCLUDED.map(item => (
                <li key={item}>
                  <Icon color={getGlobalStyle('--color-feedback-success-dark')} icon='IconMiniCheck' size={14} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {hasPaidTerm(status, new Date()) && <RenewalSection />}

          {showPrices && <p className={styles.note}>
            {firstTime && 'Confirmas con tu cuenta de Google. Una sola prueba por comercio. Si pagas durante la prueba, no pierdes los días gratis. '}
            Pagas en la página segura de la pasarela. Precios en pesos colombianos.
          </p>}
        </>
      )}

      {!mustChoose && (
        <Button className={styles.later} type='button' onClick={() => { router.push(nextPath) }}>
          {firstTime ? 'Decidir después' : nextPath === '/setup' ? 'Continuar con la configuración' : 'Ir al panel'}
        </Button>
      )}

      <SupportContact topic='mi plan' />
    </section>
  )
}
