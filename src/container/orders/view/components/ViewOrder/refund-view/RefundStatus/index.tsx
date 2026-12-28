'use client'

import { Icon } from 'pkg-components'
import React from 'react'

import { minorCOP, type RefundOrderSummaryView } from '../OrderRefundView'
import {
 correctedStatus, readMinor, refundChecks, STATUS
} from './presentation'
import { RefundChecks } from './RefundChecks'
import { RefundMetrics } from './RefundMetrics'
import styles from './RefundStatus.module.css'

export interface RefundStatusProps {
  summary?: RefundOrderSummaryView | null
  className?: string
  /** Venta vigente si esta se corrigió. */
  replacedBy?: string | null
  /** Reemplazada por una corrección; puede saberse antes que `replacedBy`. */
  corrected?: boolean
  /**
   * Abierta al montar. Si se omite, se abre solo cuando requiere atención (pendiente o en revisión,
   * importe pendiente de confirmar, evidencias o kardex sin conciliar); una devolución cerrada y
   * verificada arranca plegada. Si pasa a requerir atención tras montar (refetch), se abre.
   */
  defaultOpen?: boolean
}

/**
 * Resumen comercial de la venta tras devoluciones: qué pasó, cuánto se vendió, cuánto se reembolsó,
 * cuánto queda como mercancía neta y cuántas unidades volvieron. El estado (etiqueta) vive en el
 * encabezado de la orden; aquí no se repite. Solo presentación: no recalcula importes del backend.
 */
export const RefundStatus = React.memo(function RefundStatus({
  summary,
  className,
  replacedBy = null,
  corrected: replaced = replacedBy !== null,
  defaultOpen
}: RefundStatusProps) {
  const headingId = React.useId()
  const bodyId = React.useId()
  const pending = readMinor(summary?.pendingRefundMinor)
  const needsAttention = summary?.commercialStatus === 'REFUND_PENDING'
    || summary?.commercialStatus === 'REVIEW_REQUIRED'
    || summary?.verified === false
    || summary?.kardexVerified === false
    || (pending !== null && pending > BigInt(0))
  const [open, setOpen] = React.useState(defaultOpen ?? needsAttention)
  // Solo la transición a «requiere atención» abre: no reabre lo que el usuario plegó ni cierra lo abierto.
  const attentionRef = React.useRef(needsAttention)
  React.useEffect(() => {
    if (needsAttention && !attentionRef.current) {setOpen(true)}
    attentionRef.current = needsAttention
  }, [needsAttention])

  if (!summary || summary.commercialStatus === 'NOT_REFUNDED') {return null}

  const corrected = summary.commercialStatus === 'FULLY_REFUNDED' && replaced
  const current = corrected ? replacedBy : null
  const visual = corrected ? correctedStatus(current) : STATUS[summary.commercialStatus]

  return (
    <section
      className={[styles.card, className].filter(Boolean).join(' ')}
      data-state={summary.commercialStatus}
      data-open={open}
      aria-labelledby={headingId}
    >
      <h2 className={styles.headHeading}>
        <button
          type="button"
          className={styles.head}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => { setOpen(current => !current) }}
        >
          <span className={styles.iconShell} aria-hidden="true">
            <Icon icon={visual.icon} size={18} color="currentColor" />
          </span>
          <span className={styles.intro}>
            <span id={headingId} className={styles.title}>{visual.title}</span>
            <span className={styles.description}>{visual.description}</span>
          </span>
          {/* Plegada: el neto de mercancía resume el resultado sin abrir. */}
          <span className={styles.headSummary} aria-hidden={open}>
            <span className={styles.headSummaryLabel}>{current !== null ? 'Venta real' : 'Neto'}</span>
            <span className={styles.headSummaryValue}>{current ?? minorCOP(summary.effectiveMerchandiseMinor)}</span>
          </span>
          <span className={styles.chevron} data-open={open} aria-hidden="true">
            <Icon icon="IconArrowBottom" size={12} color="currentColor" />
          </span>
        </button>
      </h2>

      <div id={bodyId} className={styles.collapse} data-open={open} inert={!open} aria-hidden={!open}>
        <div className={styles.collapseInner}>
      <RefundMetrics summary={summary} corrected={corrected} replacedBy={current} />

      {pending !== null && pending > BigInt(0) && (
        <p className={styles.pending} role="status">
          <Icon icon="IconWallet" size={16} color="currentColor" />
          <span>
            Hay <strong>{minorCOP(summary.pendingRefundMinor)}</strong> pendiente de confirmación.
            No se ha descontado del neto.
          </span>
        </p>
      )}

      <RefundChecks checks={refundChecks(summary)} />
        </div>
      </div>
    </section>
  )
})
