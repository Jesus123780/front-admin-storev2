import { getDateFormatter } from 'npm-pkg-hook'
import { Button } from 'pkg-components'
import { useEffect, useRef } from 'react'

import {
  type AttemptOutcome, canLeaveAttempt, failedPaymentMessage, pendingRenewalMessage, waitingStep
} from './subscription'
import styles from './SubscriptionCard.module.css'
import type { CheckAnswer, SubscriptionPayment } from './useSubscription'

const waitingCopy = (outcome: AttemptOutcome, popupBlocked: boolean): { title: string, body: string } => {
  switch (waitingStep(outcome)) {
    case 'BANK': return { title: 'Tu pago está en proceso', body: 'El banco aún no lo confirma. No pagues de nuevo: tu plan se activa solo cuando llegue la respuesta.' }
    case 'REVIEW': return { title: 'Tu pago está en revisión', body: 'La pasarela no confirmó el resultado. Escribe a soporte antes de pagar de nuevo: si el primer pago se aprueba, serían dos cobros.' }
    case 'LINK_ENDED': return { title: 'El enlace de pago venció', body: 'Estamos comprobando que no haya un pago registrado. Si ya pagaste, no pagues de nuevo.' }
    default: {
      const until = outcome.expiresAt ? ` El enlace vence a las ${getDateFormatter().formatTime(outcome.expiresAt, { seconds: false })}.` : ''
      return {
        title: popupBlocked ? 'Falta pagar tu plan. Abre la página de pago para terminar.' : 'Termina el pago en tu navegador',
        body: `Tu plan se activa solo cuando se apruebe.${until}`
      }
    }
  }
}

const answerCopy = (answer: CheckAnswer): string => {
  if (answer.kind === 'NOT_YET') {return 'Aún no recibimos la confirmación. Si ya pagaste, espera unos minutos y no pagues de nuevo.'}
  return answer.reason ? `No pudimos consultar el pago: ${answer.reason}` : 'No pudimos consultar el pago. Revisa tu conexión e inténtalo de nuevo.'
}

/** Choosing the same price reopens the same link, so the previous page is not called invalid. */
const RELEASED = {
  LINK: 'Elige tu plan. Paga solo en la página que se abra ahora y cierra la anterior.',
  UNCONFIRMED: 'Elige tu plan. Si soporte confirma el pago anterior, no pagues de nuevo.'
} as const

/** State of the payment in flight: waiting, failed, active or charged without renewal. */
export const PaymentProgress = ({ payment }: { payment: SubscriptionPayment }) => {
  const { attempt, outcome, phase, popupBlocked, verifying, answer, released, check, chooseAnother, copyCheckoutUrl } = payment
  const statusRef = useRef<HTMLDivElement>(null)
  // The pressed button is gone: the focus goes on to the notice.
  useEffect(() => { if (released) {statusRef.current?.focus()} }, [released])

  const current = attempt && outcome ? { attempt, outcome } : null
  const renewal = phase === 'PENDING_RENEWAL'
  const open = current && (renewal || phase === 'WAITING') ? current : null
  const step = open && !renewal ? waitingStep(open.outcome) : null
  const copy = open && (renewal ? { title: 'Pago recibido', body: pendingRenewalMessage(open.outcome) } : waitingCopy(open.outcome, popupBlocked))
  const url = open && step === 'PAY' ? open.attempt.url : null
  const closed = !current ? released && RELEASED[released]
    : phase === 'ACTIVE' ? 'Pago aprobado. Tu plan quedó activo.'
      : phase === 'FAILED' ? failedPaymentMessage(current.outcome.status) : null

  // The status region is always mounted: screen readers only announce changes inside an existing one.
  return (
    <div className={copy || closed ? styles.attempt : styles.attempt_idle}>
      <div aria-live='polite' className={styles.attempt_copy} ref={statusRef} role='status' tabIndex={-1}>
        {copy && <strong>{copy.title}</strong>}
        {copy && <span>{copy.body}</span>}
        {open && answer && !verifying && <span className={styles.attempt_answer}>{answerCopy(answer)}</span>}
        {closed && <span>{closed}</span>}
      </div>
      {open && (
        <div className={styles.attempt_actions}>
          {url && <a className={styles.pay_link} href={url} rel='noopener noreferrer' target='_blank'>Abrir la página de pago</a>}
          <Button disabled={verifying} type='button' onClick={() => { void check(open.attempt.id) }}>
            {verifying ? 'Verificando…' : renewal ? 'Reintentar verificación' : 'Ya pagué, verificar'}
          </Button>
          {url && <button className={styles.link_button} type='button' onClick={() => { void copyCheckoutUrl(url) }}>Copiar enlace</button>}
          {step && canLeaveAttempt(open.outcome) && (
            <button className={styles.link_button} disabled={verifying} type='button' onClick={() => { void chooseAnother(open.attempt.id) }}>
              {step === 'REVIEW' ? 'Elegir un plan de todas formas' : 'Elegir otro plan'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
