import { pendingRenewalMessage } from './subscription'
import styles from './SubscriptionCard.module.css'
import type { SubscriptionPayment } from './useSubscription'

/** State of the payment in flight: waiting, failed, active or charged without renewal. */
export const PaymentProgress = ({ payment }: { payment: SubscriptionPayment }) => {
  const { attempt, outcome, phase, opening, popupBlocked, verifying, check, copyCheckoutUrl } = payment
  if (!attempt || !outcome) {return null}
  const waiting = phase === 'WAITING'

  return (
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
          <span>{popupBlocked ? 'Falta pagar tu plan. Abre la página de pago para terminar.' : 'Esperando la confirmación del pago…'}</span>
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
  )
}
