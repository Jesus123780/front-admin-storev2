'use client'

import { type AllocationResult, shareOf } from '../allocation'
import { money } from '../format'
import styles from './pay.module.css'

interface PaymentSummaryProps {
  result: AllocationResult
  /** Saldo pendiente total del proveedor (facturas + gastos a crédito). */
  /** Suma de las facturas abiertas cargadas (excluye gastos a crédito); null si no han cargado. */
  supplierBalance: string | null
  methodLabel: string
}

/**
 * Resumen en tiempo real (sticky): valor del pago, aplicado a facturas y anticipo generado, con barra proporcional.
 * El anticipo es exactamente lo no asignado; se advierte antes de confirmar.
 */
export const PaymentSummary = ({ result, supplierBalance, methodLabel }: PaymentSummaryProps) => {
  const amount = result.amountMinor ?? BigInt(0)
  const over = result.formError !== null && amount > BigInt(0) && result.appliedMinor > amount
  const appliedShare = shareOf(over ? amount : result.appliedMinor, amount)
  return (
    <aside aria-label='Resumen del pago' aria-live='polite' className={styles.summary}>
      <p className={styles.summaryTitle}>Resumen del pago</p>
      <dl className={styles.summaryList}>
        <div><dt>Valor del pago</dt><dd>{result.amountMinor !== null ? money(result.amountMinor) : '—'}</dd></div>
        <div><dt>Aplicado a facturas</dt><dd>{money(result.appliedMinor)}</dd></div>
        <div className={result.advanceMinor > BigInt(0) ? styles.summaryAdvance : ''}><dt>Anticipo generado</dt><dd>{money(result.advanceMinor)}</dd></div>
      </dl>
      <div aria-hidden='true' className={styles.split}>
        <span className={over ? styles.splitOver : styles.splitApplied} style={{ width: `${amount > BigInt(0) ? Math.min(100, appliedShare) : 0}%` }} />
        <span className={styles.splitAdvance} style={{ width: `${amount > BigInt(0) && !over ? 100 - appliedShare : 0}%` }} />
      </div>
      <p className={styles.summaryNote}>
        {result.amountMinor === null
          ? 'Escribe el valor del pago para ver su distribución.'
          : over
            ? 'Lo abonado supera el valor del pago: reduce abonos o aumenta el valor.'
            : result.advanceMinor > BigInt(0)
              ? `${money(result.advanceMinor)} quedará como anticipo del proveedor (cuenta 1330) para aplicarlo después.`
              : 'Todo el valor se aplica a facturas: no se genera anticipo.'}
      </p>
      <dl className={styles.summaryMeta}>
        <div><dt>Medio</dt><dd>{methodLabel}</dd></div>
        {supplierBalance !== null && <div><dt>Saldo de facturas</dt><dd>{money(supplierBalance)}</dd></div>}
      </dl>
    </aside>
  )
}
