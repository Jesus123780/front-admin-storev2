'use client'

import type { WalletActionResult, WalletCheckout, WalletManualPayment, WalletPaymentSetup } from 'npm-pkg-hook'
import { getDateFormatter } from 'npm-pkg-hook'
import {
 AlertInfo, Button, InputHooks, StatusTag, WalletManualConfirmation 
} from 'pkg-components'
import { useState } from 'react'

import { formatMinor } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import {
 ATTEMPT_LABEL, checkoutTag, isClosed, needsSale, reversible 
} from './labels'
import styles from './QrPayments.module.css'

const PHONE = /^3\d{9}$/
const REASON_MIN = 5

export interface CheckoutCardActions {
  running: string
  refresh: (id: string) => Promise<WalletActionResult>
  release: (id: string, reason: string) => Promise<WalletActionResult>
  retrySettlement: (id: string, cashSessionId: string) => Promise<WalletActionResult>
  reverse: (attemptId: string, phone: string) => Promise<WalletActionResult>
  confirmManual: (id: string, payment: WalletManualPayment, cashSessionId: string) => Promise<WalletActionResult>
}

/** Un cobro sin terminar o cerrado con dinero por revisar: qué se recibió, qué dice Nequi y lo que se puede hacer. */
export const CheckoutCard = ({ checkout, canApprove, sessionId, setup = null, actions }: { checkout: WalletCheckout, setup?: WalletPaymentSetup | null, canApprove: boolean, sessionId: string | null, actions: CheckoutCardActions }) => {
  const [requested, setOpen] = useState<'release' | 'reverse' | 'confirm' | null>(null)
  const [reason, setReason] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const busy = actions.running !== ''
  // Uno ya enviado no tapa los demás abonos por devolver.
  const candidates = reversible(checkout)
  const toReverse = candidates.find(({ status }) => status !== 'REVERSING') ?? candidates[0]
  const missingSale = needsSale(checkout)
  const closed = isClosed(checkout)
  const manual = checkout.mode === 'MANUAL'
  const toConfirm = manual && checkout.status === 'OPEN' && !missingSale && setup ? { ...setup.manual ?? { holderName: '' }, ...setup.settings, canConfirm: setup.canConfirm } : null
  // Si se cerró la caja u otra persona ya confirmó, la tarjeta vuelve a ofrecer sus acciones.
  const open = requested === 'confirm' && (!toConfirm || sessionId === null) ? null : requested
  const run = async (work: Promise<WalletActionResult>) => {
    setError('')
    const result = await work
    if (result.ok) {setOpen(null); setReason(''); setPhone('')} else {setError(result.message)}
    return result.ok
  }

  return (
    <article aria-label={`Cobro ${checkout.saleReference}`} className={refunds.card}>
      <div className={refunds.sectionHeader}>
        <h3 className={refunds.cardTitle}>{checkout.saleReference}</h3>
        <StatusTag {...checkoutTag(checkout)} />
      </div>
      <dl className={styles.facts}>
        <div><dt>Total por QR</dt><dd>{formatMinor(checkout.walletTotalMinor)}</dd></div>
        <div><dt>Recibido para esta venta</dt><dd>{formatMinor(checkout.receivedMinor)}</dd></div>
        <div><dt>Iniciado</dt><dd>{getDateFormatter().formatDateTime(checkout.createdAt)}</dd></div>
      </dl>
      <ul className={styles.attempts}>
        {checkout.attempts.map((attempt, index) => (
          <li key={attempt.id}>
            <span>{formatMinor(attempt.amountMinor)}</span>
            <span className={styles.code}>{manual ? checkout.receipts[index]?.externalId ?? '' : attempt.transactionId ?? attempt.reference}</span>
            <StatusTag label={attempt.status === 'PENDING' && attempt.unconfirmed ? 'Sin respuesta de Nequi' : manual ? 'Comprobado a mano' : ATTEMPT_LABEL[attempt.status].label} size='sm' tone={ATTEMPT_LABEL[attempt.status].tone} />
          </li>
        ))}
      </ul>
      {closed && <AlertInfo
        type='warning'
        message={checkout.status === 'COMPLETED' ? manual ? 'La venta ya quedó registrada y hay dinero de más por devolver desde Nequi.' : 'La venta ya quedó registrada y además hay un pago por revisar. Si sobra, pide su reverso.' : manual ? 'Este cobro se cerró con dinero recibido. Devuélvelo desde Nequi y cierra la incidencia.' : 'Este cobro ya se cerró y después quedó un pago por revisar. Si no corresponde a una venta, pide su reverso.'}
      />}
      {checkout.problem && <AlertInfo type='warning' message={checkout.problem} />}
      {error && <AlertInfo type='error' message={error} />}

      {open === 'release' && (
        <div aria-label={missingSale ? 'No se puede registrar la venta' : 'Cobrar de otra forma'} className={styles.form} role='group'>
          <p className={refunds.help}>{missingSale
            ? `Ya se recibieron ${formatMinor(checkout.receivedMinor)}. Si la venta no se puede registrar, el dinero queda por revisar y hay que devolverlo al cliente.`
            : manual ? 'La venta se podrá cobrar de otra forma. Comprueba antes en Nequi que el cliente no haya pagado.' : 'La venta se podrá cobrar de otra forma. El QR sigue siendo pagable: si alguien lo paga, quedará por revisar.'}</p>
          <InputHooks density='compact' disabled={busy} errorMessage='' maxLength={300} name={`release-${checkout.id}`} onChange={event => { setReason(event.target.value) }} title='Motivo' value={reason} />
          <div className={styles.actions}>
            <Button disabled={busy || reason.trim().length < REASON_MIN} loading={actions.running === `release:${checkout.id}`} onClick={() => { void run(actions.release(checkout.id, reason.trim())) }} primary>{missingSale ? 'Dejar el dinero por revisar' : 'Cobrar de otra forma'}</Button>
            <Button disabled={busy} onClick={() => { setOpen(null) }}>Cancelar</Button>
          </div>
        </div>
      )}
      {open === 'reverse' && toReverse && (
        <div aria-label='Pedir reverso' className={styles.form} role='group'>
          <p className={refunds.help}>Nequi devuelve {formatMinor(toReverse.amountMinor)} a quien pagó. Quedará como devuelto solo cuando Nequi lo confirme.</p>
          {toReverse.status === 'REVERSING' && <AlertInfo type='warning' message='Ya se envió un reverso y no hubo respuesta. Antes de repetirlo, revisa el movimiento en la cuenta de Nequi del comercio.' />}
          <InputHooks density='compact' disabled={busy} errorMessage={phone !== '' && !PHONE.test(phone) ? 'Son 10 dígitos y empieza por 3' : ''} inputMode='numeric' maxLength={10} name={`reverse-${checkout.id}`} onChange={event => { setPhone(event.target.value) }} title='Celular Nequi de quien pagó' value={phone} />
          <div className={styles.actions}>
            <Button destructive disabled={busy || !PHONE.test(phone)} loading={actions.running === `reverse:${toReverse.id}`} onClick={() => { void run(actions.reverse(toReverse.id, phone)) }}>Pedir reverso</Button>
            <Button disabled={busy} onClick={() => { setOpen(null) }}>Cancelar</Button>
          </div>
        </div>
      )}
      {open === 'confirm' && toConfirm && sessionId !== null && <>
        <WalletManualConfirmation busy={busy} onConfirm={payment => run(actions.confirmManual(checkout.id, payment, sessionId))} outstandingMinor={checkout.outstandingMinor} terms={toConfirm} />
        <div className={styles.actions}><Button disabled={busy} onClick={() => { setOpen(null) }}>Cancelar</Button></div>
      </>}
      {open === null && (
        <div className={styles.actions}>
          {missingSale && <Button disabled={busy || sessionId === null} loading={actions.running === `settle:${checkout.id}`} onClick={() => { if (sessionId !== null) {void run(actions.retrySettlement(checkout.id, sessionId))} }} primary>Registrar la venta</Button>}
          {toConfirm?.canConfirm && <Button disabled={busy || sessionId === null} onClick={() => { setOpen('confirm') }} primary>Confirmar pago</Button>}
          {!manual && (!closed || toReverse?.status === 'REVERSING') && <Button disabled={busy} loading={actions.running === `refresh:${checkout.id}`} onClick={() => { void run(actions.refresh(checkout.id)) }}>Consultar a Nequi</Button>}
          {canApprove && toReverse && <Button disabled={busy} onClick={() => { setOpen('reverse') }}>Pedir reverso</Button>}
          {canApprove && checkout.status === 'OPEN' && <Button disabled={busy} onClick={() => { setOpen('release') }}>{missingSale ? 'No se puede registrar' : 'Cobrar de otra forma'}</Button>}
        </div>
      )}
      {(missingSale || toConfirm?.canConfirm) && sessionId === null && <p className={refunds.help}>Abre tu caja en este equipo para {missingSale ? 'registrar la venta' : 'confirmar el pago'}.</p>}
    </article>
  )
}
