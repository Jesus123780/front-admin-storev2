'use client'

import {
 type SupplierPayment, useSupplierPaymentLedger, useSupplierPaymentMutations, useSupplierPaymentSettlement 
} from 'npm-pkg-hook'
import {
 AwesomeModal, Button, InputHooks, StatusTag 
} from 'pkg-components'
import {
 useContext, useEffect, useRef, useState 
} from 'react'

import { useAccess } from '../../../../context/AccessContext'
import { Context } from '../../../../context/Context'
import { CASH_ALREADY_RETURNED, CashReturnField } from '../../components/CashReturnField'
import { useCashReturn } from '../../components/useCashReturn'
import {
 isZero, METHOD_LABEL, money 
} from '../format'
import styles from '../payables.module.css'
import { RESOLUTION_LABEL } from '../settlement'
import { describeError } from './SectionState'

interface PaymentDetailDialogProps {
  payment: SupplierPayment | null
  canApplyAdvance: boolean
  canVoid: boolean
  onApplyAdvance: (payment: SupplierPayment) => void
  onClose: () => void
  /** Al cerrar tras una anulación sin respuesta definitiva: refrescar historial y saldos (el estado mostrado puede estar desactualizado). */
  onUncertainOutcome?: () => void
}

/** Detalle de un pago: distribución entre facturas, asiento contable y acciones (aplicar anticipo, anular). */
export const PaymentDetailDialog = ({ payment, canApplyAdvance, canVoid, onApplyAdvance, onClose, onUncertainOutcome }: PaymentDetailDialogProps) => {
  const { sendNotification } = useContext(Context)
  const { voidSupplierPayment, saving } = useSupplierPaymentMutations()
  const { canOperation } = useAccess()
  // journalEntries exige finance.read: sin él no se consulta (el cliente respondería null, no una lista vacía).
  const canReadLedger = canOperation('journalEntries', 'QUERY')
  const ledger = useSupplierPaymentLedger(payment?.id ?? null, { skip: !canReadLedger })
  const [reason, setReason] = useState('')
  /** Qué se va a anular: el pago completo o un lote de anticipo aplicado. Nada se envía hasta confirmarlo. */
  const [confirming, setConfirming] = useState<{ advanceBatch: string | null } | null>(null)
  const { settlement } = useSupplierPaymentSettlement(payment?.id ?? null)
  /** La otra parte de un pago con dos medios: se anulan juntas. */
  const partner = settlement?.payments.find(item => item.id !== payment?.id) ?? null
  /** De dónde salió el efectivo, sea este pago o su otra parte. */
  const cashLeg = payment?.method === 'CASH' ? payment : partner?.method === 'CASH' ? partner : null
  const cash = useCashReturn(canVoid && payment?.status === 'POSTED' ? cashLeg?.sessionId ?? null : null)
  const voiding = useRef(false)
  const voidUncertain = useRef(false)
  useEffect(() => { setReason(''); setConfirming(null); voidUncertain.current = false }, [payment?.id])
  const close = () => {
    if (saving) {return}
    if (voidUncertain.current) { voidUncertain.current = false; onUncertainOutcome?.() }
    onClose()
  }

  const voidIt = async (target: SupplierPayment, advanceBatch: string | null) => {
    if (saving || voiding.current) {return}
    voiding.current = true
    try {
      const result = await voidSupplierPayment(target.id, reason.trim(), advanceBatch ? { advanceBatch } : { returnSessionId: cash.returnSessionId })
      if (!result) { voidUncertain.current = true; throw new Error('Sin respuesta del servidor.') }
      sendNotification({
        title: result.success ? (advanceBatch ? 'Anticipo disponible de nuevo' : 'Pago anulado') : 'No se pudo anular',
        description: result.success ? `Se devolvió el saldo a las facturas y se reversó el asiento.${result.cashReturned === false ? ` ${CASH_ALREADY_RETURNED}` : ''}` : (result.message ?? 'No se pudo anular el pago'),
        backgroundColor: result.success ? 'success' : 'error'
      })
      if (result.success) {onClose()}
    } catch (error) {
      voidUncertain.current = true
      sendNotification({
        title: 'No se pudo confirmar la anulación',
        description: `${describeError(error instanceof Error ? error.message : '')} Verifica el estado del pago en el historial antes de reintentar.`,
        backgroundColor: 'error'
      })
    } finally {
      voiding.current = false
    }
  }

  const posted = payment?.status === 'POSTED'
  const batch = confirming?.advanceBatch ?? null
  const inBatch = payment?.applications.filter(item => item.advanceBatch === batch && item.status === 'ACTIVE') ?? []
  const canUndoAdvance = posted && canVoid && Boolean(payment?.applications.some(item => item.advanceBatch && item.status === 'ACTIVE'))
  const cashReady = batch !== null || cashLeg === null || cash.ready
  return (
    <AwesomeModal
      btnCancel={false} btnConfirm={false} customHeight='auto' footer={false} header onHide={close} padding={0}
      preventClose={saving} show={payment !== null} size={styles.dialog} title={payment ? `Pago #${payment.number}` : ''}
    >
      {payment && (
        <div className={styles.detail}>
          <dl className={styles.facts}>
            <div className={styles.fact}><dt>Proveedor</dt><dd>{payment.supplierName ?? '—'}</dd></div>
            <div className={styles.fact}><dt>Fecha contable</dt><dd>{payment.accountingDate}</dd></div>
            <div className={styles.fact}><dt>Estado</dt><dd><StatusTag label={posted ? 'Registrado' : 'Anulado'} size='sm' tone={posted ? 'success' : 'failed'} /></dd></div>
            <div className={styles.fact}><dt>Medio</dt><dd>{METHOD_LABEL[payment.method]}</dd></div>
            <div className={styles.fact}><dt>Referencia</dt><dd>{payment.reference ?? 'Sin referencia'}</dd></div>
            <div className={styles.fact}><dt>Valor pagado</dt><dd>{money(payment.amount)}</dd></div>
            <div className={styles.fact}><dt>Aplicado a facturas</dt><dd>{money(payment.applied)}</dd></div>
            <div className={styles.fact}><dt>Anticipo disponible</dt><dd className={isZero(payment.unapplied) ? '' : styles.amountAdvance}>{money(payment.unapplied)}</dd></div>
          </dl>

          {settlement && (
            <section aria-label='Cómo se liquidó'>
              <p className={styles.blockTitle}>Cómo se liquidó: {RESOLUTION_LABEL[settlement.resolution] ?? settlement.resolution}</p>
              <dl className={styles.facts}>
                <div className={styles.fact}><dt>Deuda de esas facturas</dt><dd>{money(settlement.debt)}</dd></div>
                <div className={styles.fact}><dt>Salió de la caja</dt><dd>{money(settlement.cash)}</dd></div>
                <div className={styles.fact}><dt>Salió del banco</dt><dd>{money(settlement.bank)}</dd></div>
                <div className={styles.fact}><dt>Pagó de facturas</dt><dd>{money(settlement.applied)}</dd></div>
                <div className={styles.fact}><dt>Quedó pendiente</dt><dd>{money(settlement.pending)}</dd></div>
                <div className={styles.fact}><dt>Quedó como anticipo</dt><dd>{money(settlement.advance)}</dd></div>
              </dl>
              {settlement.advanceReason && <p className={styles.notice}>Motivo del anticipo: {settlement.advanceReason}</p>}
              {partner && <p className={styles.notice}>Va junto con el pago #{partner.number} ({METHOD_LABEL[partner.method].toLowerCase()}, {money(partner.amount)}{partner.reference ? `, soporte ${partner.reference}` : ''}).</p>}
              <p className={styles.notice}>Así quedó al registrarlo, el {new Date(settlement.createdAt).toLocaleString('es-CO')}</p>
            </section>
          )}

          <div>
            <p className={styles.blockTitle}>Distribución entre facturas</p>
            {payment.applications.length === 0
              ? <p className={styles.notice}>Este pago no se ha aplicado a facturas: todo el valor quedó como anticipo.</p>
              : (
                <table className={styles.miniTable}>
                  <thead><tr><th scope='col'>Factura</th><th scope='col'>Estado</th><th className={styles.num} scope='col'>Abono</th>{canUndoAdvance && <th className={styles.num} scope='col'>Acción</th>}</tr></thead>
                  <tbody>
                    {payment.applications.map(item => (
                      <tr key={item.id}>
                        <td>#{item.invoiceNumber ?? '—'}</td>
                        <td><StatusTag label={item.status === 'ACTIVE' ? 'Vigente' : 'Revertido'} size='sm' tone={item.status === 'ACTIVE' ? 'success' : 'refunded'} /></td>
                        <td className={styles.num}>{money(item.amount)}</td>
                        {canUndoAdvance && (
                          <td className={styles.num}>
                            {item.status === 'ACTIVE' && item.advanceBatch && (
                              <Button aria-label={`Deshacer el anticipo aplicado a la factura #${item.invoiceNumber ?? '—'}`} disabled={saving} onClick={() => setConfirming({ advanceBatch: item.advanceBatch ?? null })} type='button'>Deshacer</Button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
          </div>

          <div>
            <p className={styles.blockTitle}>Trazabilidad contable</p>
            {!canReadLedger && <p className={styles.notice} role='status'>Requiere permiso de contabilidad para ver el asiento.</p>}
            {canReadLedger && ledger.loading && ledger.entries.length === 0 && <p className={styles.notice} role='status'>Cargando asiento…</p>}
            {canReadLedger && ledger.errorMessage && <p className={styles.notice} role='status'>No se pudo consultar el asiento (puede requerir permiso de contabilidad).</p>}
            {canReadLedger && !ledger.loading && !ledger.errorMessage && ledger.entries.length === 0 && <p className={styles.notice}>Sin asientos asociados a este pago.</p>}
            {ledger.entries.map(entry => (
              <table className={styles.miniTable} key={entry.id}>
                <caption className={styles.notice} style={{ captionSide: 'top', textAlign: 'left' }}>Asiento #{entry.number} · {entry.accountingDate}{entry.status !== 'POSTED' ? ` · ${entry.status}` : ''}</caption>
                <thead><tr><th scope='col'>Cuenta</th><th className={styles.num} scope='col'>Débito</th><th className={styles.num} scope='col'>Crédito</th></tr></thead>
                <tbody>
                  {entry.lines.map(line => (
                    <tr key={line.lineNo}>
                      <td>{line.accountCode} · {line.accountName}</td>
                      <td className={styles.num}>{isZero(line.debit) ? '' : money(line.debit)}</td>
                      <td className={styles.num}>{isZero(line.credit) ? '' : money(line.credit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
            <p className={styles.notice}>Las aplicaciones posteriores de anticipo y las anulaciones generan sus propios asientos en el libro diario.</p>
          </div>

          {payment.voidReason && <p className={styles.notice}>Motivo de la anulación: {payment.voidReason}</p>}

          {posted && !confirming && (canApplyAdvance || canVoid) && (
            <div className={styles.voidRow}>
              {canApplyAdvance && !isZero(payment.unapplied) && (
                <Button onClick={() => onApplyAdvance(payment)} type='button'>Aplicar anticipo</Button>
              )}
              {canVoid && <Button disabled={saving} onClick={() => setConfirming({ advanceBatch: null })} type='button'>Anular pago</Button>}
            </div>
          )}
          {posted && confirming && (
            <div aria-label={batch ? 'Deshacer anticipo aplicado' : 'Anular pago'} className={styles.voidRow} role='group'>
              <div>
                <p className={styles.blockTitle}>{batch ? '¿Deshacer este anticipo aplicado?' : `¿Anular el pago #${payment.number}?`}</p>
                <p className={styles.notice}>
                  {batch
                    ? `El dinero no se mueve: vuelve a quedar como anticipo del proveedor y ${inBatch.map(item => `la factura #${item.invoiceNumber ?? '—'} vuelve a deber ${money(item.amount)}`).join(' y ')}.`
                    : 'Las facturas vuelven a deber lo que este pago les abonó. Es definitivo: si te equivocas, tendrás que registrar un pago nuevo.'}
                </p>
                {!batch && partner && <p className={styles.notice}>También se anula el pago #{partner.number} ({METHOD_LABEL[partner.method].toLowerCase()}, {money(partner.amount)}): son las dos partes de una misma operación.</p>}
                {!batch && cashLeg && <CashReturnField cash={cash} className={styles.notice} disabled={saving} />}
              </div>
              <InputHooks
                disabled={saving}
                maxLength={300}
                name='void-reason'
                onChange={event => setReason(event.target.value)}
                placeholder='Motivo de la anulación'
                title='Motivo de la anulación'
                value={reason}
              />
              <Button disabled={saving} onClick={() => setConfirming(null)} type='button'>Volver</Button>
              <Button disabled={!reason.trim() || saving || !cashReady} onClick={() => { void voidIt(payment, batch) }} type='button'>{saving ? 'Anulando…' : batch ? 'Sí, deshacer' : 'Sí, anular'}</Button>
            </div>
          )}
        </div>
      )}
    </AwesomeModal>
  )
}
