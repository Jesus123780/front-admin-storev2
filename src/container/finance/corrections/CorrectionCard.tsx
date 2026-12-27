'use client'

import { getDateFormatter } from 'npm-pkg-hook'
import {
  CheckboxCube, InputHooks, StatusTag, type StatusTone
} from 'pkg-components'
import React, { useEffect, useState } from 'react'

import refunds from '../refunds/Refunds.module.css'
import { errorText } from './correctionApi'
import { CorrectionPreview } from './CorrectionPreview'
import styles from './Corrections.module.css'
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
  approve: (input: { id: string, quoteHash: string, login: string | null, password: string }) => Promise<void>
  reject: (id: string, reason: string) => Promise<void>
  apply: (id: string, moneyConfirmed: boolean) => Promise<unknown>
}

/** Quién pidió, autorizó y aplicó: la bitácora de la corrección. */
const Trail = ({ correction }: { correction: SaleCorrection }) => <ul className={styles.trail} aria-label='Historial de la corrección'>
  <li>Pidió: {correction.requestedByName ?? 'Sin nombre'} · {when(correction.requestedAt)}</li>
  {correction.approvedAt !== null && <li>Autorizó: {correction.approvedByName ?? 'Propietario'} · {when(correction.approvedAt)}</li>}
  {correction.appliedAt !== null && <li>Aplicó: {correction.appliedByName ?? 'Sin nombre'} · {when(correction.appliedAt)}</li>}
  {correction.rejectedAt !== null && <li>Descartó: {correction.rejectedByName ?? 'Sin nombre'} · {when(correction.rejectedAt)}{correction.rejectReason ? ` · ${correction.rejectReason}` : ''}</li>}
</ul>

/** Solicitud en curso (autorizar, aplicar o descartar) o registro ya cerrado. */
export const CorrectionCard = ({ correction, isOwner, actions, onDone, onOpenSale }: {
  correction: SaleCorrection
  isOwner: boolean
  actions?: CorrectionCardActions
  onDone?: () => void
  onOpenSale?: (reference: string) => void
}) => {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [money, setMoney] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const expired = useExpired(correction)
  const status = statusOf(correction, expired)
  const active = !correction.expired && (correction.status === 'REQUESTED' || correction.status === 'APPROVED')
  const needsOwner = correction.status === 'REQUESTED' || expired
  const charge = !correction.quote.customerDeltaMinor.startsWith('-')
  const needsMoney = correction.quote.customerDeltaMinor !== '0'
  const busy = actions?.busy === true
  const run = async (action: () => Promise<unknown>) => {
    setFailure(null)
    try { await action(); onDone?.() } catch (error) { setFailure(errorText(error)); onDone?.() }
  }
  const authorize = (event: React.FormEvent) => {
    event.preventDefault()
    if (!actions || busy || password === '' || (!isOwner && login.trim() === '')) {return}
    const secret = password
    // La clave no se queda en pantalla ni en memoria después de enviarla.
    setPassword('')
    void run(async () => { await actions.approve({ id: correction.id, quoteHash: correction.quoteHash, login: isOwner ? null : login.trim(), password: secret }) })
  }

  return <article className={`${refunds.panel} ${styles.request}`} aria-label={`Corrección de ${correction.saleReference}`}>
    <div className={styles.cardHead}>
      <h3 className={refunds.cardTitle}>{correction.kind === 'PAYMENT' ? 'Cambio de medio de pago' : 'Cambio de productos o descuento'}</h3>
      <StatusTag label={status.label} tone={status.tone} size='sm' />
    </div>
    <p className={refunds.help}>Venta <strong>{correction.saleReference}</strong>{correction.resultReference !== null && <> → <strong>{correction.resultReference}</strong></>} · {CAUSES[correction.reasonCode]}: {correction.reason}</p>
    <CorrectionPreview quote={correction.quote} showLines />
    <Trail correction={correction} />
    {onOpenSale && <button type='button' className={refunds.textButton} onClick={() => { onOpenSale(correction.resultReference ?? correction.saleReference) }}>Abrir la venta</button>}

    {correction.expired && actions && (correction.mine || isOwner) && <>
      <p className={refunds.help}>Pasaron más de 24 horas sin resolverse: ya no se puede autorizar. Si todavía hace falta, pídela de nuevo.</p>
      {failure !== null && <p className={refunds.fieldError} role='alert'>{failure}</p>}
      <button type='button' className={refunds.textButton} disabled={busy} onClick={() => { void run(async () => { await actions.reject(correction.id, 'Venció sin resolverse') }) }}>Descartar solicitud</button>
    </>}
    {active && actions && <>
      {needsOwner && <form className={styles.owner} onSubmit={authorize} aria-label='Autorización del propietario'>
        <p className={refunds.help}><strong>{expired ? 'La autorización venció.' : 'Falta que el propietario autorice.'}</strong> {isOwner ? 'Confirma con tu clave.' : 'Lo mejor es que lo haga desde su equipo, en Corregir ventas → Pendientes. También puede escribir su clave aquí; no la guardes en este navegador.'}</p>
        {!isOwner && <InputHooks autoComplete='off' density='compact' disabled={busy} inputMode='email' name='correction-owner-login' title='Correo del propietario' value={login} onChange={event => { setLogin(event.target.value) }} />}
        <InputHooks autoComplete='new-password' density='compact' disabled={busy} name='correction-owner-password' revealable={false} title='Clave del propietario' type='password' value={password} errorMessage='' onChange={event => { setPassword(event.target.value) }} />
        <button type='submit' className={correction.mine && !isOwner ? refunds.secondary : refunds.primary} disabled={busy || password === '' || (!isOwner && login.trim() === '')}>{busy ? 'Verificando…' : 'Autorizar corrección'}</button>
      </form>}
      {!needsOwner && correction.mine && <div className={styles.owner}>
        {needsMoney && <CheckboxCube checked={money} disabled={busy} id={`money-${correction.id}`} label={charge ? 'Ya le cobré la diferencia al cliente.' : 'Ya le devolví la diferencia al cliente.'} onChange={event => { setMoney(event.target.checked) }} size='sm' />}
        <button type='button' className={refunds.primary} aria-busy={busy} disabled={busy || (needsMoney && !money)} onClick={() => { void run(async () => { await actions.apply(correction.id, money) }) }}>{busy ? 'Aplicando…' : 'Aplicar corrección'}</button>
      </div>}
      {!needsOwner && !correction.mine && <p className={refunds.help} role='status'>Autorizada. La aplica {correction.requestedByName ?? 'quien la pidió'} desde su caja.</p>}
      {failure !== null && <p className={refunds.fieldError} role='alert'>{failure}</p>}
      {(correction.mine || isOwner) && <button type='button' className={refunds.textButton} disabled={busy} onClick={() => { void run(async () => { await actions.reject(correction.id, correction.mine ? 'Descartada por quien la pidió' : 'No autorizada por el propietario') }) }}>Descartar solicitud</button>}
    </>}
  </article>
}
