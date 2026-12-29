'use client'

import { electronicRefundMinor, type SaleRefundView } from 'npm-pkg-hook'
import { StatusTag } from 'pkg-components'

import { formatMinor, hasElectronicLeg } from './refundMoney'
import styles from './Refunds.module.css'

export interface RefundResult {
  refund: SaleRefundView
  /** Nombre de la caja que entregó el efectivo; null si no fue en efectivo. */
  cashName: string | null
}

export interface RefundResultPanelProps {
  result: RefundResult
  onShowHistory: () => void
  onDismiss: () => void
}

/** Resultado persistente de la última devolución registrada. */
export function RefundResultPanel ({ result, onShowHistory, onDismiss }: RefundResultPanelProps) {
  const { refund, cashName } = result
  const mixed = hasElectronicLeg(refund)
  const completed = refund.status === 'COMPLETED'
  return <section className={styles.result} aria-labelledby='refund-result-heading' role='status'>
    <div className={styles.resultHeader}>
      <h2 id='refund-result-heading' className={styles.cardTitle}>{completed ? 'Devolución confirmada' : 'Devolución pendiente de proveedor'}</h2>
      <StatusTag label={completed ? 'Confirmada' : 'Pendiente'} tone={completed ? 'success' : 'pending'} size='sm' />
    </div>
    <dl className={styles.resultList}>
      <div><dt>Importe</dt><dd>{formatMinor(refund.amountMinor)}</dd></div>
      <div><dt>Método</dt><dd>{mixed ? 'Efectivo y proveedor externo' : refund.cashSessionId !== null ? 'Efectivo' : 'Proveedor externo'}</dd></div>
      {refund.cashSessionId !== null && <div><dt>{completed ? 'Caja que entregó' : 'Caja que entrega al confirmar'}</dt><dd>{cashName ?? `Caja ${refund.cashSessionId.slice(0, 8)}`}</dd></div>}
    </dl>
    <p className={styles.help}>{completed
      ? 'El dinero y el inventario quedaron registrados.'
      : mixed ? `Quedan pendientes las dos partes. Devuelve ${formatMinor(electronicRefundMinor(refund))} por el medio electrónico; el efectivo se entrega cuando un supervisor confirme ese abono.`
      : 'Queda pendiente hasta que un supervisor confirme el abono del proveedor. Aún no cuenta como reembolsado.'}</p>
    <div className={styles.actions}>
      <button type='button' className={styles.secondary} onClick={onShowHistory}>Ver historial</button>
      <button type='button' className={styles.textButton} onClick={onDismiss}>Cerrar</button>
    </div>
  </section>
}
