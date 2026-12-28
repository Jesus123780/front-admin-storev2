'use client'

import { getDateFormatter } from 'npm-pkg-hook'
import {
  AlertInfo, CheckboxCube, Icon, Options, StatusTag, type StatusTone
} from 'pkg-components'
import React, {
  useEffect, useRef, useState
} from 'react'

import refunds from '../refunds/Refunds.module.css'
import { ActionButton } from './ActionButton'
import type { OwnerMethod } from './correctionApi'
import styles from './CorrectionCard.module.css'
import { type CorrectionFailure, correctionFailure } from './correctionFailure'
import {
 ChargeRows, CorrectionPreview, hasCharges, QuoteNotices 
} from './CorrectionPreview'
import { CorrectionPrint } from './CorrectionPrint'
import corrections from './Corrections.module.css'
import { OwnerAuthorization } from './OwnerAuthorization'
import type { ReasonCode, SaleCorrection } from './types'

const when = (value: string) => getDateFormatter().formatDateTime(value)
const TICK_MS = 5000

/** La autorización del propietario vence: el estado se recalcula con el reloj, sin esperar al servidor. */
const useExpired = (correction: SaleCorrection): boolean => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (correction.status !== 'APPROVED') {return undefined}
    const timer = setInterval(() => { setNow(Date.now()) }, TICK_MS)
    return () => { clearInterval(timer) }
  }, [correction.status])
  return correction.status === 'APPROVED' && correction.approvalExpiresAt !== null && Date.parse(correction.approvalExpiresAt) <= now
}
const CAUSES: Record<ReasonCode, string> = { WRONG_METHOD: 'Medio de pago equivocado', WRONG_PRODUCT: 'Producto o cantidad equivocada', MISSING_DISCOUNT: 'Descuento mal aplicado', CUSTOMER_REQUEST: 'El cliente lo pidió', OTHER: 'Otro' }
const statusOf = (correction: SaleCorrection, expired: boolean): { label: string, tone: StatusTone } =>
  correction.expired ? { label: 'Solicitud vencida', tone: 'expired' }
    : expired ? { label: 'Autorización vencida', tone: 'expired' }
    : ({ REQUESTED: { label: 'Espera al propietario', tone: 'pending' }, APPROVED: { label: 'Autorizada', tone: 'success' }, APPLIED: { label: 'Aplicada', tone: 'success' }, REJECTED: { label: 'Descartada', tone: 'failed' } } as const)[correction.status]

export interface CorrectionCardActions {
  busy: boolean
  ownerMethod: OwnerMethod
  confirmingId: string | null
  cancelGoogle: () => void
  approve: (input: { id: string, quoteHash: string, login: string | null, password: string }) => Promise<void>
  approveWithGoogle: (input: { id: string, quoteHash: string }) => Promise<void>
  reject: (id: string, reason: string) => Promise<void>
  apply: (id: string, moneyConfirmed: boolean) => Promise<unknown>
}

const SESSION_STATUS: Record<string, string> = { OPEN: 'abierto', CLOSING: 'en cierre', PENDING_APPROVAL: 'por aprobar', CLOSED: 'cerrado' }

const Event = ({ label, who, at }: { label: string, who: string, at: string }) => <div>
  <dt>{label}</dt>
  <dd>{who}<span className={styles.when}>{when(at)}</span></dd>
</div>

/** Trazabilidad: quién pidió, autorizó, aplicó o descartó, y los datos de la venta que no cambian la decisión. */
const Details = ({ correction, closed }: { correction: SaleCorrection, closed: boolean }) => {
  const [open, setOpen] = useState(false)
  const { quote } = correction

  return <Options active={open} density='compact' variant='bordered' label='Detalles y trazabilidad' handleClick={() => { setOpen(value => !value) }}>
    <dl className={styles.trail} aria-label='Historial de la corrección'>
      <Event label='Pidió' who={correction.requestedByName ?? 'Sin nombre'} at={correction.requestedAt} />
      {correction.approvedAt !== null && <Event label='Autorizó' who={correction.approvedByName ?? 'Propietario'} at={correction.approvedAt} />}
      {correction.appliedAt !== null && <Event label='Aplicó' who={correction.appliedByName ?? 'Sin nombre'} at={correction.appliedAt} />}
      {correction.rejectedAt !== null && <Event label='Descartó' who={correction.rejectedByName ?? 'Sin nombre'} at={correction.rejectedAt} />}
      <div><dt>Venta cobrada</dt><dd>{when(quote.soldAt)}</dd></div>
      <div><dt>Caja del cobro</dt><dd>{quote.registerName}{quote.originalSessionStatus in SESSION_STATUS && <span className={styles.when}>Turno {SESSION_STATUS[quote.originalSessionStatus]} al pedirla</span>}</dd></div>
      {quote.drawerName !== quote.registerName && <div><dt>Se corrige desde</dt><dd>{quote.drawerName}</dd></div>}
    </dl>
    {closed && <div className={styles.charges}><QuoteNotices quote={quote} mode='record' /></div>}
    {correction.kind === 'PAYMENT' && hasCharges(quote) && <dl className={`${corrections.compare} ${styles.charges}`} aria-label='Descuento e impuestos'><ChargeRows quote={quote} /></dl>}
  </Options>
}

type Step = 'google' | 'password' | 'apply' | 'reject'
const FAILED: Record<Step, string> = { google: 'Google no confirmó la autorización', password: 'No se pudo autorizar', apply: 'No se pudo aplicar', reject: 'No se pudo descartar' }

/** Solicitud en curso (autorizar, aplicar o descartar) o registro ya cerrado. */
export const CorrectionCard = ({ correction, isOwner, actions, onDone, onOpenSale }: {
  correction: SaleCorrection
  isOwner: boolean
  actions?: CorrectionCardActions
  onDone?: () => void
  onOpenSale?: (reference: string) => void
}) => {
  const [money, setMoney] = useState(false)
  const [failure, setFailure] = useState<CorrectionFailure | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  const running = useRef(false)
  const cancelled = useRef(false)
  const authorizing = useRef<'google' | 'password' | null>(null)
  const approvedRef = useRef<HTMLDivElement>(null)
  const expired = useExpired(correction)
  const status = statusOf(correction, expired)
  const active = !correction.expired && (correction.status === 'REQUESTED' || correction.status === 'APPROVED')
  const closed = !active || !actions
  const needsOwner = correction.status === 'REQUESTED' || expired
  // La hora termina en «p. m.»: va en medio de la frase para no duplicar el punto.
  const before = correction.approvalExpiresAt === null ? '' : ` antes de ${when(correction.approvalExpiresAt)}`
  const charge = !correction.quote.customerDeltaMinor.startsWith('-')
  const needsMoney = correction.quote.customerDeltaMinor !== '0'
  const waiting = actions?.confirmingId === correction.id
  const busy = actions?.busy === true || step !== null
  const run = async (next: Step, action: () => Promise<unknown>) => {
    // Dos clics en el mismo instante llegan antes de que el botón se deshabilite.
    if (running.current || busy) {return}
    running.current = true
    cancelled.current = false
    authorizing.current = next === 'google' || next === 'password' ? next : null
    setStep(next); setFailure(null)
    try { await action() } catch (error) { if (!cancelled.current) {setFailure(correctionFailure(error, FAILED[next], next === 'google'))} } finally { running.current = false; authorizing.current = null; setStep(null) }
    onDone?.()
  }

  // Un error de antes no acompaña al estado nuevo. El de «Aplicar» llega con el estado ya en APPROVED, así que se conserva.
  useEffect(() => { setFailure(null) }, [correction.status, correction.approvedAt])

  // Si la tarjeta sale de pantalla o deja de pedir autorización, su espera se corta: nada se autoriza sin nadie mirando.
  // El fallo de una autorización que ya no hace falta tampoco se muestra.
  const latest = useRef(actions)
  useEffect(() => { latest.current = actions })
  const asksOwner = active && needsOwner
  useEffect(() => () => {
    if (authorizing.current === null) {return}
    cancelled.current = true
    if (authorizing.current === 'google' && latest.current?.confirmingId === correction.id) {latest.current.cancelGoogle()}
  }, [asksOwner, correction.id])

  // Al autorizar desaparece el formulario: el foco pasa a lo que sigue, no al inicio de la página.
  const authorizedHere = useRef(false)
  useEffect(() => {
    if (needsOwner || !authorizedHere.current) {return}
    authorizedHere.current = false
    approvedRef.current?.focus()
  }, [needsOwner])
  const authorize = (via: 'google' | 'password', action: () => Promise<void>) => { void run(via, async () => { await action(); authorizedHere.current = true }) }

  const discard = (reason: string) => <ActionButton intent='danger' busy={busy} loading={step === 'reject'} loadingText='Descartando…' onClick={() => { void run('reject', async () => { await actions?.reject(correction.id, reason) }) }}>Descartar solicitud</ActionButton>
  // Si el método cambió a Google durante el envío, el campo ya no está: el rechazo se muestra aquí.
  const passwordShown = active && needsOwner && !(isOwner && actions?.ownerMethod === 'google')
  const problem = failure !== null && !(failure.field && passwordShown) && <AlertInfo type='error' size='sm' title={failure.title} message={failure.message} className={styles.alert} />

  return <article className={`${refunds.panel} ${corrections.request} ${styles.card}`} aria-label={`Corrección de ${correction.saleReference}`}>
    <header className={styles.head}>
      <div className={styles.titleRow}>
        <h3 className={refunds.cardTitle}>{correction.kind === 'PAYMENT' ? 'Cambio de medio de pago' : 'Cambio de productos o descuento'}</h3>
        <StatusTag label={status.label} tone={status.tone} size='sm' />
      </div>
      <p className={refunds.help}>Venta <strong>{correction.saleReference}</strong>{correction.resultReference !== null && <> → <strong>{correction.resultReference}</strong></>} · {CAUSES[correction.reasonCode]}: {correction.reason}</p>
      {correction.status === 'REJECTED' && correction.rejectReason !== null && <p className={refunds.help}>Motivo del descarte: {correction.rejectReason}</p>}
      <div className={styles.links}>
        {onOpenSale && <button type='button' className={`${refunds.textButton} ${styles.open}`} onClick={() => { onOpenSale(correction.resultReference ?? correction.saleReference) }}>Abrir la venta</button>}
        <CorrectionPrint correction={correction} status={status.label} cause={CAUSES[correction.reasonCode]} />
      </div>
    </header>
    <CorrectionPreview quote={correction.quote} showLines applied={correction.status === 'APPLIED'} notices={closed ? 'record' : 'pending'} />
    <Details correction={correction} closed={closed} />

    {correction.expired && actions && (correction.mine || isOwner) && <div className={styles.owner}>
      <p className={refunds.help}>Pasaron más de 24 horas sin resolverse: ya no se puede autorizar. Si todavía hace falta, pídela de nuevo.</p>
      {problem}
      {discard('Venció sin resolverse')}
    </div>}
    {active && actions && <div className={styles.owner}>
      {needsOwner && <OwnerAuthorization id={correction.id} isOwner={isOwner} ownerMethod={actions.ownerMethod} expired={expired} emphasis={isOwner || !correction.mine} busy={busy} waiting={waiting} step={waiting ? 'google' : step === 'google' || step === 'password' ? step : null}
        passwordError={failure?.field ? failure.message : ''} onEdit={() => { setFailure(null) }}
        onCancel={() => { cancelled.current = true; actions.cancelGoogle() }}
        onGoogle={() => { authorize('google', async () => { await actions.approveWithGoogle({ id: correction.id, quoteHash: correction.quoteHash }) }) }}
        onPassword={(login, password) => { authorize('password', async () => { await actions.approve({ id: correction.id, quoteHash: correction.quoteHash, login, password }) }) }} />}
      {!needsOwner && <div ref={approvedRef} tabIndex={-1} className={styles.approved}>
        <span className={styles.approvedIcon} aria-hidden='true'><Icon icon='IconShield' size={18} color='currentColor' /></span>
        <p role='status'><strong>Autorizada por {correction.approvedByName ?? 'el propietario'}.</strong> {correction.mine ? `Aplícala${before} para terminar.` : `${correction.requestedByName ?? 'Quien la pidió'} debe aplicarla${before} desde su caja.`}</p>
      </div>}
      {!needsOwner && correction.mine && <>
        {needsMoney && <CheckboxCube checked={money} disabled={busy} id={`money-${correction.id}`} label={charge ? 'Ya le cobré la diferencia al cliente.' : 'Ya le devolví la diferencia al cliente.'} onChange={event => { setMoney(event.target.checked) }} size='sm' />}
        <ActionButton intent='primary' busy={busy} disabled={needsMoney && !money} loading={step === 'apply'} loadingText='Aplicando…' onClick={() => { void run('apply', async () => { await actions.apply(correction.id, money) }) }}>Aplicar corrección</ActionButton>
      </>}
      {problem}
      {(correction.mine || isOwner) && discard(correction.mine ? 'Descartada por quien la pidió' : 'No autorizada por el propietario')}
    </div>}
  </article>
}
