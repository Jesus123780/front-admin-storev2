'use client'

import { formatNumber } from 'pkg-components'
import React from 'react'

import { minorCOP, type RefundOrderSummaryView } from '../OrderRefundView'
import { Hint } from './Hint'
import { minorShare, readMinor } from './presentation'
import styles from './RefundStatus.module.css'

type ShareBarProps = {
  /** Proporción principal (0–100). */
  value: number
  /** Segmento adicional pendiente, a continuación del principal. */
  pending?: number | null
  label: string
  caption: string
  kind: 'money' | 'units'
}

/** Barra fina de proporción. Su duración crece con el valor para que el movimiento sea proporcional. */
const ShareBar = ({ value, pending, label, caption, kind }: ShareBarProps) => {
  const clamped = Math.min(100, Math.max(0, value))
  const pendingClamped = pending ? Math.min(100 - clamped, Math.max(0, pending)) : 0
  const style = {
    '--share': `${clamped}%`,
    '--share-pending': `${pendingClamped}%`,
    '--share-duration': `${Math.round(150 + clamped)}ms`
  } as React.CSSProperties

  return (
    <span className={styles.share} data-kind={kind}>
      <span
        className={styles.shareTrack}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        style={style}
      >
        <span className={styles.shareFill} />
        {pendingClamped > 0 && <span className={styles.sharePending} />}
      </span>
      <span className={styles.shareCaption}>{caption}</span>
    </span>
  )
}

/**
 * Métricas del resumen: venta original, reembolso confirmado, unidades devueltas y, como resultado,
 * el neto de mercancía. El porcentaje de dinero y el de unidades se muestran por separado: pueden diferir.
 */
export const RefundMetrics = ({ summary, corrected = false, replacedBy = null }: { summary: RefundOrderSummaryView, corrected?: boolean, replacedBy?: string | null }) => {
  const moneyShare = minorShare(summary.originalMerchandiseMinor, summary.confirmedRefundMinor)
  const pendingShare = minorShare(summary.originalMerchandiseMinor, summary.pendingRefundMinor)
  const soldUnits = summary.lines.reduce((total, line) => total + line.soldQuantity, 0)
  const returnedUnits = summary.lines.reduce((total, line) => total + line.returnedQuantity, 0)
  const unitsShare = soldUnits > 0 ? Math.min(100, (returnedUnits / soldUnits) * 100) : null
  const net = readMinor(summary.effectiveMerchandiseMinor)

  return (
    <dl className={styles.metrics}>
      <div className={styles.metric}>
        <dt className={styles.metricLabel}>
          Venta original
          <Hint text="Mercancía vendida después de descuentos. No incluye propina ni domicilio." />
        </dt>
        <dd className={styles.metricValue}>{minorCOP(summary.originalMerchandiseMinor)}</dd>
      </div>

      <div className={styles.metric}>
        <dt className={styles.metricLabel}>
          {corrected ? 'Revertido por la corrección' : 'Reembolso confirmado'}
          <Hint text={corrected
            ? 'Movimiento interno de la corrección: esta versión se revierte completa y se registra la nueva.'
            : 'Solo cuenta lo devuelto y confirmado; un reembolso pendiente no se descuenta todavía.'} />
        </dt>
        <dd className={styles.metricValue}>− {minorCOP(summary.confirmedRefundMinor)}</dd>
        {moneyShare !== null && (
          <dd className={styles.metricExtra}>
            <ShareBar
              kind="money"
              value={moneyShare}
              pending={pendingShare}
              label={corrected ? 'Porcentaje del importe revertido por la corrección' : 'Porcentaje del importe de mercancía reembolsado'}
              caption={`${formatNumber(moneyShare, { maximumFractionDigits: 1 })}% del importe`}
            />
          </dd>
        )}
      </div>

      <div className={styles.metric}>
        <dt className={styles.metricLabel}>
          {corrected ? 'Unidades revertidas' : 'Unidades devueltas'}
          <Hint text={corrected
            ? 'Las unidades de esta versión se revierten aquí y las correctas se registran en la venta real.'
            : 'Unidades devueltas sobre las vendidas. El historial de la venta no se modifica.'} />
        </dt>
        <dd className={styles.metricValue}>
          {returnedUnits} <span className={styles.metricDenominator}>/ {soldUnits}</span>
        </dd>
        {unitsShare !== null && (
          <dd className={styles.metricExtra}>
            <ShareBar
              kind="units"
              value={unitsShare}
              label={corrected ? 'Porcentaje de unidades revertidas' : 'Porcentaje de unidades devueltas'}
              caption={`${formatNumber(unitsShare, { maximumFractionDigits: 0 })}% de las unidades`}
            />
          </dd>
        )}
      </div>

      <div className={`${styles.metric} ${styles.metricNet}`}>
        <dt className={styles.metricLabel}>
          {corrected ? 'Neto en esta versión' : 'Neto de mercancía'}
          <Hint text={corrected
            ? 'Queda en cero porque esta versión se reemplazó. No es dinero perdido.'
            : 'Venta original menos reembolsos confirmados. No es el total cobrado ni el saldo pendiente.'} />
        </dt>
        <dd className={styles.netValue} data-zero={net !== null && net === BigInt(0)}>
          {minorCOP(summary.effectiveMerchandiseMinor)}
        </dd>
        <dd className={styles.metricCaption}>{corrected ? `El valor vigente está en ${replacedBy ?? 'la venta real'}` : 'Después de devoluciones confirmadas'}</dd>
      </div>
    </dl>
  )
}
