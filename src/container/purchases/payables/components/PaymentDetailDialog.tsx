'use client'

import {
 type SupplierPayment, useSupplierPaymentLedger, useSupplierPaymentMutations 
} from 'npm-pkg-hook'
import {
 AwesomeModal, Button, InputHooks, StatusTag 
} from 'pkg-components'
import {
 useContext, useEffect, useRef, useState 
} from 'react'

import { useAccess } from '../../../../context/AccessContext'
import { Context } from '../../../../context/Context'
import {
 isZero, METHOD_LABEL, money 
} from '../format'
import styles from '../payables.module.css'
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
  const voiding = useRef(false)
  const voidUncertain = useRef(false)
  useEffect(() => { setReason(''); voidUncertain.current = false }, [payment?.id])
  const close = () => {
    if (saving) {return}
    if (voidUncertain.current) { voidUncertain.current = false; onUncertainOutcome?.() }
    onClose()
  }

  const voidIt = async (target: SupplierPayment) => {
    if (saving || voiding.current) {return}
    voiding.current = true
    try {
      const result = await voidSupplierPayment(target.id, reason.trim())
      if (!result) { voidUncertain.current = true; throw new Error('Sin respuesta del servidor.') }
      sendNotification({
        title: result.success ? 'Pago anulado' : 'No se pudo anular',
        description: result.success ? 'Se devolvió el saldo a las facturas y se reversó el asiento' : (result.message ?? 'No se pudo anular el pago'),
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

          <div>
            <p className={styles.blockTitle}>Distribución entre facturas</p>
            {payment.applications.length === 0
              ? <p className={styles.notice}>Este pago no se ha aplicado a facturas: todo el valor quedó como anticipo.</p>
              : (
                <table className={styles.miniTable}>
                  <thead><tr><th scope='col'>Factura</th><th scope='col'>Estado</th><th className={styles.num} scope='col'>Abono</th></tr></thead>
                  <tbody>
                    {payment.applications.map(item => (
                      <tr key={item.id}>
                        <td>#{item.invoiceNumber ?? '—'}</td>
                        <td><StatusTag label={item.status === 'ACTIVE' ? 'Vigente' : 'Revertido'} size='sm' tone={item.status === 'ACTIVE' ? 'success' : 'refunded'} /></td>
                        <td className={styles.num}>{money(item.amount)}</td>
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

          {posted && (canApplyAdvance || canVoid) && (
            <div className={styles.voidRow}>
              {canVoid && (
                <InputHooks
                  maxLength={300}
                  name='void-reason'
                  onChange={event => setReason(event.target.value)}
                  placeholder={payment.method === 'CASH' ? 'Motivo (el efectivo vuelve a la caja)' : 'Motivo de la anulación'}
                  title='Motivo de la anulación'
                  value={reason}
                />
              )}
              {canApplyAdvance && !isZero(payment.unapplied) && (
                <Button onClick={() => onApplyAdvance(payment)} type='button'>Aplicar anticipo</Button>
              )}
              {canVoid && <Button disabled={!reason.trim() || saving} onClick={() => { void voidIt(payment) }} type='button'>{saving ? 'Anulando…' : 'Anular pago'}</Button>}
            </div>
          )}
        </div>
      )}
    </AwesomeModal>
  )
}
