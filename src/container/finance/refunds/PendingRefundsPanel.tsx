'use client'

import { getDateFormatter, usePendingSaleRefunds } from 'npm-pkg-hook'
import { AlertInfo, StatusTag } from 'pkg-components'

import { formatMinor } from './refundMoney'
import styles from './Refunds.module.css'

interface PendingRefundsPanelProps {
  /** Permiso de lectura de devoluciones (getPendingSaleRefunds); sin él no se consulta ni se muestra. */
  canRead: boolean
  /** Abre la venta para confirmar o cancelar su devolución desde el historial. */
  onOpenSale: (saleReference: string) => void
  disabled?: boolean
}

const age = (days: number): string => days === 0 ? 'Hoy' : days === 1 ? 'Hace 1 día' : `Hace ${days} días`

/**
 * R-01: devoluciones externas (tarjeta o transferencia) solicitadas y aún sin confirmar. No vencen ni se confirman
 * solas: hasta que alguien confirme el abono, la venta no muestra el reintegro ni el libro diario lo registra.
 * Se actualiza sola cuando otra pestaña o sesión confirma o cancela (señal financiera del comercio).
 */
export function PendingRefundsPanel ({ canRead, onOpenSale, disabled = false }: PendingRefundsPanelProps) {
  const { pending, loading, error } = usePendingSaleRefunds(50, canRead)
  if (!canRead) {return null}
  const when = (value: string) => getDateFormatter().formatDateTime(value, { fallback: '—' })
  const total = pending.reduce((sum, refund) => sum + BigInt(refund.amountMinor), BigInt(0))

  return <section className={styles.card} aria-labelledby='refund-pending-heading' aria-busy={loading}>
    <h2 id='refund-pending-heading' className={styles.cardTitle}>Devoluciones pendientes de confirmar</h2>
    {error && <AlertInfo type='error' role='status' title='No se pudieron consultar las devoluciones pendientes' message='Revisa la conexión; las ventas se pueden buscar igual.' />}
    {!error && !loading && pending.length === 0 && <p className={styles.help}>No hay devoluciones esperando confirmación.</p>}
    {pending.length > 0 && <p className={styles.help}>
      {pending.length === 1 ? '1 devolución' : `${pending.length} devoluciones`} por {formatMinor(total.toString())}. Confírmalas cuando veas el abono en el banco o el datáfono; hasta entonces no se registran en ventas ni en contabilidad.
    </p>}
    {pending.map(refund => <article className={styles.history} key={refund.id} aria-label={`Devolución pendiente de ${refund.saleReference} por ${formatMinor(refund.amountMinor)}`}>
      <div className={styles.historyHeader}>
        <strong>{refund.saleReference} · {formatMinor(refund.amountMinor)}</strong>
        <StatusTag label={age(refund.ageDays)} size='sm' tone={refund.ageDays >= 3 ? 'review' : 'pending'} />
      </div>
      <small className={styles.help}>Solicitada: {when(refund.requestedAt)} · Motivo: {refund.reason}</small>
      <div className={styles.actions}>
        <button type='button' className={styles.secondary} disabled={disabled} onClick={() => { onOpenSale(refund.saleReference) }}
          aria-label={`Abrir la venta ${refund.saleReference} para confirmar o cancelar la devolución`}>Abrir venta</button>
      </div>
    </article>)}
  </section>
}
