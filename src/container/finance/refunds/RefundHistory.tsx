'use client'

import Link from 'next/link'
import {
  type CancelRefundInput, type ConfirmExternalRefundInput, electronicRefundMinor, getDateFormatter, getRefundFailure, refundErrorCode, type SaleRefundView
} from 'npm-pkg-hook'
import {
 InputHooks, StatusTag, type StatusTone 
} from 'pkg-components'
import {
  type RefObject, useEffect, useRef, useState
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { EXTERNAL_REFERENCE_FIELD_CODES, REFUND_ERROR_MESSAGES } from './refundMessages'
import { cashLegMinor, formatMinor, hasElectronicLeg } from './refundMoney'
import styles from './Refunds.module.css'

const REFUND_STATUS: Record<string, { label: string, tone: StatusTone }> = {
  PENDING_EXTERNAL: { label: 'Pendiente de abono', tone: 'pending' },
  COMPLETED: { label: 'Confirmada', tone: 'success' },
  CANCELLED: { label: 'Cancelada', tone: 'expired' }
}

type ActorRefund = Pick<SaleRefundView, 'status' | 'requestedByName' | 'requestedByEmployeeId' | 'requestedAt' | 'confirmedByName' | 'confirmedByEmployeeId' | 'confirmedAt'>

/** Actor visible: enlace a su ficha si es empleado y el rol puede ver empleados; el id interno nunca se muestra. */
function Actor ({ name, employeeId, canViewEmployees }: { name: string | null | undefined, employeeId: string | null | undefined, canViewEmployees: boolean }) {
  const label = name?.trim() || 'un usuario sin nombre registrado'
  return employeeId && canViewEmployees
    ? <Link className={styles.actorLink} href={`/management/employees/${encodeURIComponent(employeeId)}`}>{label}</Link>
    : <>{label}</>
}

/**
 * Quién solicitó y quién devolvió (confirmó el abono o entregó el efectivo), con fecha y enlace a la ficha.
 * @param props - Devolución y permiso para ver empleados.
 * @returns Línea de auditoría.
 */
export function RefundActors ({ refund, canViewEmployees }: { refund: ActorRefund, canViewEmployees: boolean }) {
  const when = (value: string | null | undefined) => getDateFormatter().formatDateTime(value ?? null, { fallback: '—' })
  return <>
    Solicitó <Actor name={refund.requestedByName} employeeId={refund.requestedByEmployeeId} canViewEmployees={canViewEmployees} /> · {when(refund.requestedAt)}
    {refund.status === 'COMPLETED' && <>. Devolvió <Actor name={refund.confirmedByName} employeeId={refund.confirmedByEmployeeId} canViewEmployees={canViewEmployees} /> · {when(refund.confirmedAt)}</>}
  </>
}

/** Rechazos de la confirmación que no cambian la venta ni el historial: basta el aviso junto al botón. */
const CONFIRM_INLINE_ONLY_CODES: ReadonlySet<string> = new Set(['REFUND_SECOND_APPROVER_REQUIRED', 'REFUND_FORBIDDEN', 'FORBIDDEN', 'REFUND_MANAGED_BY_CANCELLATION'])

/** Intento por acción: firma, llave y el texto exacto enviado (lo que se reenvía tras un resultado incierto). */
interface Attempt { signature: string, key: string, text: string }

export interface RefundHistoryProps {
  refunds: readonly SaleRefundView[]
  canConfirm: boolean
  /** Operador autenticado (regla de dos personas); null mientras se consulta. */
  actorId?: string | null
  /** SUPERADMIN (dueño): puede confirmar la devolución que él mismo solicitó. */
  superAdmin?: boolean
  /** El rol puede abrir la ficha de empleados (enlaces en quién solicitó / devolvió). */
  canViewEmployees?: boolean
  canCancel: boolean
  disabled: boolean
  confirmExternal: (input: ConfirmExternalRefundInput) => Promise<SaleRefundView>
  cancel: (input: CancelRefundInput) => Promise<SaleRefundView>
  onError: (error: unknown) => void
  onDone: (title: string, description: string) => void
  headingRef?: RefObject<HTMLHeadingElement | null>
}

/**
 * Reutiliza la llave de un intento con el mismo contenido; un rechazo definitivo (sin
 * verificación por llave) la libera para que la corrección use una nueva.
 */
function useAttempts () {
  const attempts = useRef(new Map<string, Attempt>())
  const locks = useRef(new Set<string>())
  async function run<T> (id: string, signature: string, text: string, execute: (key: string) => Promise<T>): Promise<T | null> {
    const previous = attempts.current.get(id)
    if ((previous !== undefined && previous.signature !== signature) || locks.current.has(id)) {return null}
    const attempt = previous ?? { signature, key: newIdempotencyKey(), text }
    attempts.current.set(id, attempt)
    locks.current.add(id)
    try {
      const result = await execute(attempt.key)
      attempts.current.delete(id)
      return result
    } catch (caught) {
      if (getRefundFailure(caught)?.verifyByKey !== true) {attempts.current.delete(id)}
      throw caught
    } finally {
      locks.current.delete(id)
    }
  }
  const pending = (id: string): Attempt | undefined => attempts.current.get(id)
  return { run, pending }
}

/** Historial de devoluciones de la venta, con confirmación de abono externo y cancelación de pendientes. */
export function RefundHistory ({ refunds, canConfirm, actorId = null, superAdmin = false, canViewEmployees = false, canCancel, disabled, confirmExternal, cancel, onError, onDone, headingRef }: RefundHistoryProps) {
  const [confirmId, setConfirmId] = useState('')
  const [cancelId, setCancelId] = useState('')
  const [externalReference, setExternalReference] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [referenceError, setReferenceError] = useState<string | null>(null)
  // Rechazo definitivo de la confirmación (p. ej. regla de dos personas): se muestra junto al botón que lo causó.
  const [confirmError, setConfirmError] = useState<{ title: string, description: string } | null>(null)
  // El paso abierto (confirmar o cancelar) recibe el foco y queda a la vista: es la única acción posible en ese momento.
  const stepRef = useRef<HTMLDivElement | null>(null)
  const [submitting, setSubmitting] = useState(false)
  useEffect(() => {
    const step = stepRef.current
    if (step === null) {return}
    step.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    step.querySelector<HTMLElement>('input, textarea')?.focus()
  }, [confirmId, cancelId])
  const closeStep = () => { setConfirmId(''); setCancelId(''); setReferenceError(null); setConfirmError(null) }
  const confirmations = useAttempts()
  const cancellations = useAttempts()

  async function confirm (refundId: string) {
    const id = `confirm:${refundId}`
    // Tras un resultado incierto se reenvía el texto guardado del intento (no lo que haya en pantalla) con la misma llave.
    // La referencia es opcional: vacía se envía como null (no toda transferencia o datáfono la entrega).
    const reference = confirmations.pending(id)?.text ?? externalReference.trim()
    const signature = JSON.stringify({ refundId, externalReference: reference })
    setReferenceError(null); setConfirmError(null); setSubmitting(true)
    try {
      const done = await confirmations.run(id, signature, reference, key => confirmExternal({ refundId, externalReference: reference || null, externallyVerified: true, idempotencyKey: key }))
      if (done === null) {return}
      setConfirmId(''); setExternalReference('')
      onDone('Reembolso confirmado', 'Se registró la evidencia de devolución externa.')
    } catch (caught) {
      const code = refundErrorCode(caught)
      // Rechazo definitivo del comprobante: se corrige en su campo (la llave ya quedó liberada).
      if (typeof code === 'string' && EXTERNAL_REFERENCE_FIELD_CODES.has(code)) {
        setReferenceError(REFUND_ERROR_MESSAGES[code]?.description ?? null)
        return
      }
      // Siempre visible junto al botón; los rechazos que no exigen recargar nada se resuelven solo aquí.
      const known = typeof code === 'string' ? REFUND_ERROR_MESSAGES[code] : undefined
      setConfirmError(known ?? { title: 'No se pudo confirmar el abono', description: caught instanceof Error ? caught.message : 'Intenta de nuevo.' })
      if (typeof code === 'string' && CONFIRM_INLINE_ONLY_CODES.has(code)) {return}
      onError(caught)
    }
    finally { setSubmitting(false) }
  }

  async function cancelRefund (refundId: string) {
    const id = `cancel:${refundId}`
    const reason = cancellations.pending(id)?.text ?? cancelReason.trim()
    if (!reason) {return}
    const signature = JSON.stringify({ refundId, reason })
    try {
      const done = await cancellations.run(id, signature, reason, key => cancel({ refundId, reason, idempotencyKey: key }))
      if (done === null) {return}
      setCancelId(''); setCancelReason('')
      onDone('Solicitud cancelada', 'No se generó desembolso ni se movió inventario.')
    } catch (caught) { onError(caught) }
  }

  // Con un intento sin resolver el campo muestra (y bloquea) el texto que se reenviará.
  const pendingConfirm = (refundId: string) => confirmations.pending(`confirm:${refundId}`)?.text
  const pendingCancel = (refundId: string) => cancellations.pending(`cancel:${refundId}`)?.text

  return <section className={styles.card} aria-labelledby='refund-history-heading'>
    <h2 id='refund-history-heading' ref={headingRef} tabIndex={-1} className={styles.cardTitle}>Historial y confirmaciones</h2>
    {refunds.length === 0 && <p className={styles.help}>Aún no se han registrado devoluciones para esta venta.</p>}
    {refunds.map(refund => <article className={styles.history} key={refund.id} aria-label={`Devolución de ${formatMinor(refund.amountMinor)}`}>
      <div className={styles.historyHeader}>
        <strong>{formatMinor(refund.amountMinor)}</strong>
        <StatusTag label={REFUND_STATUS[refund.status]?.label ?? 'Cancelada'} size='sm' tone={REFUND_STATUS[refund.status]?.tone ?? 'expired'} />
      </div>
      <small className={styles.help}>Motivo: {refund.reason}</small>
      <small className={styles.help}><RefundActors refund={refund} canViewEmployees={canViewEmployees} /></small>
      {refund.status === 'PENDING_EXTERNAL' && hasElectronicLeg(refund) && <p className={styles.help}>Se pagó con dos medios. Devuelve <strong>{formatMinor(electronicRefundMinor(refund))}</strong> por el medio electrónico. Los <strong>{formatMinor(cashLegMinor(refund))}</strong> en efectivo todavía no se entregan: salen de la caja al confirmar.</p>}
      {refund.status === 'PENDING_EXTERNAL' && !hasElectronicLeg(refund) && <p className={styles.help}>Se pagó con tarjeta o transferencia: el dinero no sale de la caja. Devuélvelo por el mismo medio (anulación en el datáfono o transferencia desde el banco) y confirma aquí cuando el cliente lo haya recibido.</p>}
      {refund.status === 'PENDING_EXTERNAL' && canConfirm && !superAdmin && actorId !== null && refund.requestedBy === actorId && <p className={styles.note}>Tú solicitaste esta devolución: otra persona con permiso de aprobación debe confirmar el abono.</p>}
      {refund.status === 'PENDING_EXTERNAL' && confirmId !== refund.id && cancelId !== refund.id && <div className={styles.actions}>
        {canConfirm && !(!superAdmin && actorId !== null && refund.requestedBy === actorId) && <button className={styles.secondary} disabled={disabled} type='button' onClick={() => { setConfirmId(refund.id); setCancelId(''); setReferenceError(null); setConfirmError(null) }}>Confirmar abono</button>}
        {canCancel && <button className={styles.secondary} disabled={disabled} type='button' onClick={() => { setCancelId(refund.id); setConfirmId('') }}>Cancelar</button>}
      </div>}
      {confirmId === refund.id && <div className={styles.inline} ref={stepRef} role='group' aria-label='Confirmar abono'>
        <p className={styles.help}>Confírmalo solo cuando veas el abono en el portal del banco o del datáfono.{superAdmin ? '' : ' Debe hacerlo un supervisor distinto de quien solicitó la devolución.'}</p>
        {hasElectronicLeg(refund) && <p className={styles.note}>Comprueba {formatMinor(electronicRefundMinor(refund))} en el proveedor y entrega {formatMinor(cashLegMinor(refund))} en efectivo ahora: la caja lo descuenta al confirmar.</p>}
        <div className={styles.field}>
          <InputHooks
            aria-label='Número de la anulación o transferencia (opcional)'
            errorMessage={referenceError ?? ''}
            maxLength={200}
            name={`refund-reference-${refund.id}`}
            onChange={event => { setExternalReference(event.target.value); setReferenceError(null) }}
            placeholder='Ej.: aprobación del datáfono o comprobante del banco'
            readOnly={pendingConfirm(refund.id) !== undefined}
            title='Número de la anulación o transferencia (opcional)'
            value={pendingConfirm(refund.id) ?? externalReference}
          />
        </div>
        {confirmError !== null && <p role='alert' className={styles.fieldError}><strong>{confirmError.title}.</strong> {confirmError.description}</p>}
        <div className={styles.actions}>
          <button type='button' className={styles.primary} disabled={disabled || submitting} aria-busy={submitting} onClick={() => { void confirm(refund.id) }}>{submitting ? 'Confirmando…' : 'Confirmo que el cliente recibió el dinero'}</button>
          <button type='button' className={styles.secondary} disabled={disabled} onClick={closeStep}>Volver</button>
        </div>
      </div>}
      {cancelId === refund.id && <div className={styles.inline} ref={stepRef} role='group' aria-label='Cancelar solicitud'>
        <div className={styles.field}>
          <InputHooks
            aria-label='Motivo de la cancelación'
            as='textarea'
            errorMessage=''
            maxLength={500}
            name={`refund-cancel-reason-${refund.id}`}
            onChange={event => { setCancelReason(event.target.value) }}
            placeholder='Por qué se cancela la solicitud pendiente'
            readOnly={pendingCancel(refund.id) !== undefined}
            rows={2}
            title='Motivo de la cancelación'
            value={pendingCancel(refund.id) ?? cancelReason}
          />
        </div>
        <button type='button' className={styles.primary} disabled={disabled || !(pendingCancel(refund.id) ?? cancelReason.trim())} onClick={() => { void cancelRefund(refund.id) }}>Confirmar cancelación pendiente</button>
        <button type='button' className={styles.secondary} disabled={disabled} onClick={closeStep}>Volver</button>
      </div>}
    </article>)}
  </section>
}
