'use client'

import { electronicRefundMinor, type SaleCancellationView } from 'npm-pkg-hook'
import {
 AlertInfo, Button, CheckboxCube, CollapsibleSection, InputHooks, ProcessStepper 
} from 'pkg-components'
import { useState } from 'react'

import { formatMinor } from '../refunds/refundMoney'
import styles from '../refunds/Refunds.module.css'
import {
 dateInputToIso, FISCAL_LABELS, followUpStep, lifecycleSteps 
} from './cancellationFlow'
import { CreditNoteStep } from './CreditNoteStep'
import { FollowUpDateField } from './FollowUpDateField'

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
  onRegisterCreditNote: (input: { documentReference: string, issuedAt: string }) => void | Promise<void>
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
  const [recoveryReason, setRecoveryReason] = useState('')
  if (step === null) {return null}

  const isRequester = !superAdmin && actorId !== null && refund !== null && refund.requestedBy === actorId
  const isConfirmer = !superAdmin && actorId !== null && refund !== null && refund.confirmedBy === actorId
  const settledAt = dateInputToIso(settledDate)
  // En una venta mixta el proveedor solo responde por su parte; el efectivo sale de la caja al confirmar.
  const externalMinor = refund === null ? '0' : electronicRefundMinor(refund)
  const cashMinor = refund === null ? '0' : (BigInt(refund.amountMinor) - BigInt(externalMinor)).toString()

  return <section className={styles.panel} aria-labelledby='cancellation-follow-up-heading'>
    <h2 id='cancellation-follow-up-heading' tabIndex={-1} className={styles.cardTitle}>Seguimiento de la cancelación</h2>
    {view.paymentKind !== null && <ProcessStepper steps={lifecycleSteps(view)} ariaLabel='Estado posterior a la solicitud' />}

    {step === 'CONFIRM_EXTERNAL' && refund !== null && <div className={styles.stack}>
      <p className={styles.help}>
        Se solicitó devolver <strong>{formatMinor(externalMinor)}</strong> por el medio original. Confírmalo cuando el abono aparezca en el
        portal del proveedor; si el banco lo rechaza, retira la solicitud (no se movió dinero).
        {cashMinor !== '0' && <> Al confirmar salen además <strong>{formatMinor(cashMinor)}</strong> en efectivo de la caja: entrégalos en ese momento.</>}
      </p>
      {canApprove && !isRequester && <>
        <div className={styles.field}>
          <InputHooks aria-label='Comprobante del abono' name='externalReference' value={externalReference} disabled={locked}
            range={{ min: 0, max: TEXT_MAX }} placeholder='Número de autorización o comprobante (opcional)'
            onChange={event => { setExternalReference(event.target.value.slice(0, TEXT_MAX)); setAttested(false) }} />
        </div>
        <CheckboxCube checked={attested} disabled={locked} id='cancellation-external-ack' size='sm'
          label='Verifiqué el abono en el portal del proveedor.' onChange={event => { setAttested(event.target.checked) }} />
        <Button type='button' primary disabled={locked || !attested}
          onClick={() => { props.onConfirmExternal({ refundId: refund.id, externalReference: externalReference.trim() || null }) }}>
          Confirmar abono externo
        </Button>
      </>}
      {canApprove && isRequester && <p className={styles.note}>Tú solicitaste esta devolución: otra persona con permiso de aprobación debe confirmarla.</p>}
      {!canApprove && <p className={styles.note}>Un supervisor con permiso de aprobación debe confirmar el abono.</p>}
      {canMove && <CollapsibleSection title='Retirar la solicitud' subtitle='Si el banco la rechazó' density='compact'>
        <div className={styles.field}>
          <InputHooks aria-label='Motivo del retiro' as='textarea' name='withdrawReason' value={withdrawReason} disabled={locked} required
            range={{ min: 0, max: REASON_MAX }} placeholder='Por qué se retira la devolución'
            onChange={event => { setWithdrawReason(event.target.value.slice(0, REASON_MAX)) }} />
        </div>
        <Button type='button' disabled={locked || withdrawReason.trim() === ''}
          onClick={() => { props.onWithdraw({ refundId: refund.id, reason: withdrawReason.trim() }) }}>Retirar solicitud</Button>
      </CollapsibleSection>}
    </div>}

    {step === 'VERIFY_PROVIDER' && refund !== null && <div className={styles.stack}>
      <p className={styles.help}>
        El operador confirmó el abono. Falta conciliarlo con el extracto del proveedor: el importe debe ser exactamente
        <strong> {formatMinor(externalMinor)}</strong>. No mueve dinero.
      </p>
      {canApprove && !isConfirmer && <>
        <div className={styles.field}>
          <InputHooks aria-label='Referencia del extracto' name='providerReference' value={providerReference} disabled={locked} required
            range={{ min: 0, max: TEXT_MAX }} placeholder='Referencia del movimiento en el extracto'
            onChange={event => { setProviderReference(event.target.value.slice(0, TEXT_MAX)) }} />
        </div>
        <FollowUpDateField id='provider-settled' label='Fecha de liquidación' value={settledDate} disabled={locked} onChange={setSettledDate} />
        <Button type='button' primary disabled={locked || providerReference.trim() === '' || settledAt === null}
          onClick={() => {
            if (settledAt !== null) {props.onVerifyProvider({ providerReference: providerReference.trim(), settledAmountMinor: externalMinor, settledAt })}
          }}>
          Conciliar {formatMinor(externalMinor)} con el proveedor
        </Button>
      </>}
      {canApprove && isConfirmer && <p className={styles.note}>Tú confirmaste el abono: otra persona debe conciliarlo con el extracto.</p>}
      {!canApprove && <p className={styles.note}>Un supervisor con permiso de aprobación debe conciliar el abono.</p>}
    </div>}

    {step === 'ISSUE_CREDIT_NOTE' && <CreditNoteStep refundId={refund?.id ?? null} saleReference={view.saleReference} refundedMinor={refund?.amountMinor ?? null}
      canApprove={canApprove} locked={locked} onRegister={props.onRegisterCreditNote} />}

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
          <Button type='button' primary disabled={locked || recoveryReason.trim() === ''}
            onClick={() => { props.onRecover(recoveryReason.trim()) }}>Recuperar cancelación</Button>
        </>
        : <p className={styles.note}>Un supervisor con permiso de aprobación debe recuperar esta cancelación.</p>}
    </div>}

    {step === 'CLOSE_REVIEW' && <div className={styles.stack}>
      <AlertInfo type='warning' title='En revisión manual'
        message='Mientras la revisión siga abierta, esta venta no se puede cancelar. Si ya la revisaste y no hubo devolución, ciérrala: no mueve dinero ni inventario y la venta queda libre para cancelarla.' />
      {canApprove
        ? <>
          <div className={styles.field}>
            <InputHooks aria-label='Resultado de la revisión' as='textarea' name='reviewReason' value={recoveryReason} disabled={locked} required
              range={{ min: 0, max: REASON_MAX }} placeholder='Por ejemplo: el extracto muestra un solo cobro'
              onChange={event => { setRecoveryReason(event.target.value.slice(0, REASON_MAX)) }} />
          </div>
          <Button type='button' primary disabled={locked || recoveryReason.trim() === ''}
            onClick={() => { props.onRecover(recoveryReason.trim()) }}>Cerrar la revisión sin cancelar la venta</Button>
        </>
        : <p className={styles.note}>Un supervisor con permiso de aprobación debe cerrar esta revisión.</p>}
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
