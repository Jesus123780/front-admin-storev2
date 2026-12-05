'use client'

import type { SalePaymentEvidence } from 'npm-pkg-hook'
import { useId, useState } from 'react'

import { formatMinor, parseMinor } from './refundMoney'
import styles from './Refunds.module.css'

const ZERO = BigInt(0)

/**
 * Diferencia con signo explícito (+/−), tal como la envía el servidor.
 * @param minor - Centavos como texto.
 * @returns Texto formateado.
 */
export function signedMinor (minor: string): string {
  const value = parseMinor(minor)
  if (value === null) {return '—'}
  return value > ZERO ? `+${formatMinor(minor)}` : formatMinor(minor)
}

const cashConfirmed = (evidence: readonly SalePaymentEvidence[], direction: string) =>
  evidence.filter(item => item.paymentKind === 'CASH' && item.status === 'CONFIRMED' && item.direction === direction)

export interface RefundRoundingHelpProps {
  /** Ajuste cotizado por el servidor (efectivo − importe). */
  roundingMinor: bigint
  evidence: readonly SalePaymentEvidence[] | null
}

/** «¿Por qué?» del ajuste de redondeo: explicación clara y, si hay evidencia de pagos, sus cifras. */
export function RefundRoundingHelp ({ roundingMinor, evidence }: RefundRoundingHelpProps) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const collections = evidence === null ? [] : cashConfirmed(evidence, 'COLLECTION')
  const refunds = evidence === null ? [] : cashConfirmed(evidence, 'REFUND')
  return <div className={styles.rounding}>
    <button type='button' className={styles.textButton} aria-expanded={open} aria-controls={panelId} onClick={() => { setOpen(previous => !previous) }}>
      ¿Por qué hay un ajuste de redondeo?
    </button>
    {open && <div id={panelId} className={styles.roundingPanel}>
      <p>{roundingMinor > ZERO
        ? 'La caja entrega efectivo en múltiplos de su unidad. Lo entregado en total sigue al cobro en efectivo redondeado y, al devolver todo, se completa exactamente lo que el cliente pagó en efectivo. Por eso esta vez se entrega un poco más que el importe reembolsable.'
        : 'La caja entrega efectivo en múltiplos de su unidad. Esta vez se entrega un poco menos que el importe reembolsable: el efectivo entregado en total nunca supera lo que el cliente pagó en efectivo.'}</p>
      {collections.length > 0 && <ul className={styles.roundingList}>
        {collections.map(item => <li key={item.id}>
          Cobro original en efectivo: recibido {formatMinor(item.settlementAmountMinor)} de {formatMinor(item.amountAppliedMinor)} ({signedMinor(item.roundingDeltaMinor)})
        </li>)}
        {refunds.map(item => <li key={item.id}>
          Devolución previa: entregado {formatMinor(item.settlementAmountMinor)} de {formatMinor(item.amountAppliedMinor)} ({signedMinor(item.roundingDeltaMinor)})
        </li>)}
        {collections.length === 1 && <li>
          Al completar la devolución se entrega exactamente lo que el cliente pagó en efectivo: {formatMinor(collections[0].settlementAmountMinor)}
        </li>}
      </ul>}
    </div>}
  </div>
}
