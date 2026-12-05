'use client'

import type { SaleCancellationView } from 'npm-pkg-hook'
import {
 AlertInfo, InputHooks, ProcessStepper 
} from 'pkg-components'
import { useState } from 'react'

import { formatMinor } from '../refunds/refundMoney'
import styles from '../refunds/Refunds.module.css'
import {
 dateInputToIso, FISCAL_LABELS, followUpStep, lifecycleSteps 
} from './cancellationFlow'
import local from './CancellationsPage.module.css'

const TEXT_MAX = 200
const REASON_MAX = 1000

export interface CancellationFollowUpPanelProps {
  view: SaleCancellationView
  /** Operador autenticado (regla de dos personas); null mientras se consulta. */
  actorId: string | null
  /** SUPERADMIN (dueño): exento de las reglas de segunda persona. */
  superAdmin?: boolean
  canApprove: boolean
  canMove: boolean
  /** Hay una operación en curso o un intento sin verificar: nada se envía. */
  locked: boolean
  /** externalReference null: el proveedor no entregó comprobante (opcional). */
  onConfirmExternal: (input: { refundId: string, externalReference: string | null }) => void
  onWithdraw: (input: { refundId: string, reason: string }) => void
  onVerifyProvider: (input: { providerReference: string, settledAmountMinor: string, settledAt: string }) => void
  onRegisterCreditNote: (input: { documentReference: string, issuedAt: string }) => void
  onRecover: (reason: string) => void
}

/**
 * Lo que queda después de solicitar la cancelación, en el orden en que ocurre:
 * abono externo (o entrega en efectivo) → conciliación con el proveedor → nota crédito.
 * Cada acción la decide el servidor; aquí solo se recogen los datos y se respetan permisos y la regla de dos personas.
 */
export function CancellationFollowUpPanel (props: CancellationFollowUpPanelProps) {
  const { view, actorId, canApprove, canMove, locked, superAdmin = false } = props
  const step = followUpStep(view)
  const refund = view.latestCancellationRefund
  const [externalReference, setExternalReference] = useState('')
  const [attested, setAttested] = useState(false)
  const [withdrawReason, setWithdrawReason] = useState('')
  const [providerReference, setProviderReference] = useState('')
  const [settledDate, setSettledDate] = useState('')
  const [creditNote, setCreditNote] = useState('')
  const [issuedDate, setIssuedDate] = useState('')
  const [recoveryReason, setRecoveryReason] = useState('')
  if (step === null) {return null}

  const isRequester = !superAdmin && actorId !== null && refund !== null && refund.requestedBy === actorId
  const isConfirmer = !superAdmin && actorId !== null && refund !== null && refund.confirmedBy === actorId
  const settledAt = dateInputToIso(settledDate)
  const issuedAt = dateInputToIso(issuedDate)

  return <section className={styles.panel} aria-labelledby='cancellation-follow-up-heading'>
    <h2 id='cancellation-follow-up-heading' tabIndex={-1} className={styles.cardTitle}>Seguimiento de la cancelación</h2>
    {view.paymentKind !== null && <ProcessStepper steps={lifecycleSteps(view)} ariaLabel='Estado posterior a la solicitud' />}

    {step === 'CONFIRM_EXTERNAL' && refund !== null && <div className={styles.stack}>
      <p className={styles.help}>
        Se solicitó devolver <strong>{formatMinor(refund.amountMinor)}</strong> por el medio original. Confírmalo cuando el abono aparezca en el
        portal del proveedor; si el banco lo rechaza, retira la solicitud (no se movió dinero).
      </p>
      {canApprove && !isRequester && <>
        <div className={styles.field}>
          <InputHooks aria-label='Comprobante del abono' name='externalReference' value={externalReference} disabled={locked}
            range={{ min: 0, max: TEXT_MAX }} placeholder='Número de autorización o comprobante (opcional)'
            onChange={event => { setExternalReference(event.target.value.slice(0, TEXT_MAX)); setAttested(false) }} />
        </div>
        <label className={local.check}>
          <input type='checkbox' checked={attested} disabled={locked} onChange={event => { setAttested(event.target.checked) }} />
          <span>Verifiqué el abono en el portal del proveedor.</span>
        </label>
        <button type='button' className={styles.primary} disabled={locked || !attested}
          onClick={() => { props.onConfirmExternal({ refundId: refund.id, externalReference: externalReference.trim() || null }) }}>
          Confirmar abono externo
        </button>
      </>}
      {canApprove && isRequester && <p className={styles.note}>Tú solicitaste esta devolución: otra persona con permiso de aprobación debe confirmarla.</p>}
      {!canApprove && <p className={styles.note}>Un supervisor con permiso de aprobación debe confirmar el abono.</p>}
      {canMove && <details className={styles.inline}>
        <summary>Retirar la solicitud (el banco la rechazó)</summary>
        <div className={styles.field}>
          <InputHooks aria-label='Motivo del retiro' as='textarea' name='withdrawReason' value={withdrawReason} disabled={locked} required
            range={{ min: 0, max: REASON_MAX }} placeholder='Por qué se retira la devolución'
            onChange={event => { setWithdrawReason(event.target.value.slice(0, REASON_MAX)) }} />
        </div>
        <button type='button' className={styles.secondary} disabled={locked || withdrawReason.trim() === ''}
          onClick={() => { props.onWithdraw({ refundId: refund.id, reason: withdrawReason.trim() }) }}>Retirar solicitud</button>
      </details>}
    </div>}

    {step === 'VERIFY_PROVIDER' && refund !== null && <div className={styles.stack}>
      <p className={styles.help}>
        El operador confirmó el abono. Falta conciliarlo con el extracto del proveedor: el importe debe ser exactamente
        <strong> {formatMinor(refund.amountMinor)}</strong>. No mueve dinero.
      </p>
      {canApprove && !isConfirmer && <>
        <div className={styles.field}>
          <InputHooks aria-label='Referencia del extracto' name='providerReference' value={providerReference} disabled={locked} required
            range={{ min: 0, max: TEXT_MAX }} placeholder='Referencia del movimiento en el extracto'
            onChange={event => { setProviderReference(event.target.value.slice(0, TEXT_MAX)) }} />
        </div>
        <label className={local.dateField}>
          <span>Fecha de liquidación</span>
          <input type='date' value={settledDate} disabled={locked} required onChange={event => { setSettledDate(event.target.value) }} />
        </label>
        {settledDate !== '' && settledAt === null && <p className={styles.fieldError}>La fecha no puede ser futura.</p>}
        <button type='button' className={styles.primary} disabled={locked || providerReference.trim() === '' || settledAt === null}
          onClick={() => {
            if (settledAt !== null) {props.onVerifyProvider({ providerReference: providerReference.trim(), settledAmountMinor: refund.amountMinor, settledAt })}
          }}>
          Conciliar {formatMinor(refund.amountMinor)} con el proveedor
        </button>
      </>}
      {canApprove && isConfirmer && <p className={styles.note}>Tú confirmaste el abono: otra persona debe conciliarlo con el extracto.</p>}
      {!canApprove && <p className={styles.note}>Un supervisor con permiso de aprobación debe conciliar el abono.</p>}
    </div>}

    {step === 'ISSUE_CREDIT_NOTE' && <div className={styles.stack}>
      <p className={styles.help}>La cancelación está cerrada financieramente. Registra la nota crédito emitida para cerrar el documento de la venta.</p>
      {canApprove
        ? <>
          <div className={styles.field}>
            <InputHooks aria-label='Número de la nota crédito' name='creditNote' value={creditNote} disabled={locked} required
              range={{ min: 0, max: TEXT_MAX }} placeholder='Prefijo y número de la nota crédito'
              onChange={event => { setCreditNote(event.target.value.slice(0, TEXT_MAX)) }} />
          </div>
          <label className={local.dateField}>
            <span>Fecha de emisión</span>
            <input type='date' value={issuedDate} disabled={locked} required onChange={event => { setIssuedDate(event.target.value) }} />
          </label>
          {issuedDate !== '' && issuedAt === null && <p className={styles.fieldError}>La fecha no puede ser futura.</p>}
          <button type='button' className={styles.primary} disabled={locked || creditNote.trim() === '' || issuedAt === null}
            onClick={() => { if (issuedAt !== null) {props.onRegisterCreditNote({ documentReference: creditNote.trim(), issuedAt })} }}>
            Registrar nota crédito
          </button>
        </>
        : <p className={styles.note}>Un supervisor con permiso de aprobación debe registrar la nota crédito.</p>}
    </div>}

    {step === 'RECOVER' && <div className={styles.stack}>
      <AlertInfo type='warning' title='Cancelación interrumpida'
        message='Se interrumpió antes de terminar. Si la devolución ya se registró, se enlaza; si no, se descarta sin mover dinero y la venta queda libre para cancelarla de nuevo.' />
      {canApprove
        ? <>
          <div className={styles.field}>
            <InputHooks aria-label='Motivo de la recuperación' as='textarea' name='recoveryReason' value={recoveryReason} disabled={locked} required
              range={{ min: 0, max: REASON_MAX }} placeholder='Por ejemplo: la caja se cerró durante la cancelación'
              onChange={event => { setRecoveryReason(event.target.value.slice(0, REASON_MAX)) }} />
          </div>
          <button type='button' className={styles.primary} disabled={locked || recoveryReason.trim() === ''}
            onClick={() => { props.onRecover(recoveryReason.trim()) }}>Recuperar cancelación</button>
        </>
        : <p className={styles.note}>Un supervisor con permiso de aprobación debe recuperar esta cancelación.</p>}
    </div>}

    {step === 'CLOSED' && <p role='status' className={styles.note}>
      Cancelación cerrada: {FISCAL_LABELS[view.fiscalStatus ?? ''] ?? 'sin estado fiscal'}
      {view.fiscalDocumentReference ? <> · <strong>{view.fiscalDocumentReference}</strong></> : null}.
    </p>}

    {(view.providerReference || view.fiscalDocumentReference) && <dl className={styles.resultList}>
      {view.providerReference && <div><dt>Extracto del proveedor</dt><dd>{view.providerReference}</dd></div>}
      {view.fiscalDocumentReference && <div><dt>Nota crédito</dt><dd>{view.fiscalDocumentReference}</dd></div>}
    </dl>}
  </section>
}
