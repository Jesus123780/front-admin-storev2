'use client'

import type { SupplierPayableBucket, SupplierPayablesSummary } from 'npm-pkg-hook'
import {
 formatNumber, Skeleton, Tooltip 
} from 'pkg-components'

import { shareOf } from '../allocation'
import {
 AGING_BUCKETS, minorOf, money 
} from '../format'
import styles from '../payables.module.css'
import { ErrorState } from './SectionState'

interface PayablesSummaryProps {
  summary: SupplierPayablesSummary | null
  loading: boolean
  /** Fallo de la consulta: sin resumen se muestra el error con reintento, nunca una sección vacía. */
  errorMessage?: string | null
  networkError?: boolean
  onRetry?: () => void
  /** Filtro activo de la tabla, para marcar el tramo seleccionado. */
  bucket: SupplierPayableBucket | null
  onBucket: (bucket: SupplierPayableBucket | null) => void
}

/**
 * Indicadores y antigüedad de toda la cartera, calculados en el servidor (importes exactos, sin recálculo).
 * Los anticipos se muestran aparte: no se descuentan de la deuda porque se aplican factura por factura.
 */
export const PayablesSummary = ({ summary, loading, errorMessage = null, networkError = false, onRetry, bucket, onBucket }: PayablesSummaryProps) => {
  if (!summary) {
    if (errorMessage && onRetry) {return <ErrorState message={errorMessage} networkError={networkError} onRetry={onRetry} retrying={loading} />}
    if (!loading) {return null}
    return (
      <div aria-busy='true' aria-label='Cargando resumen de cuentas por pagar' className={styles.kpis} role='status'>
        {Array.from({ length: 5 }, (_, index) => (
          <div className={styles.kpi} key={index}>
            <Skeleton height={12} width='60%' />
            <Skeleton height={20} width='45%' />
          </div>
        ))}
      </div>
    )
  }
  const total = minorOf(summary.total)
  const overdue = minorOf(summary.overdue)
  const current = minorOf(summary.current)
  return (
    <>
      <section aria-label='Resumen de cuentas por pagar' className={styles.kpis}>
        <div className={styles.kpi}>
          <span className={styles.kpiHead}>Total por pagar</span>
          <span className={styles.kpiValue} title={money(summary.total)}>{money(summary.total)}</span>
          <span className={styles.kpiHint}>Facturas y gastos a crédito con saldo</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiHead}><span aria-hidden='true' className={styles.kpiDot} style={{ background: 'var(--ap-age-0)' }} />Saldo al día</span>
          <span className={styles.kpiValue}>{money(summary.current)}</span>
          <span className={styles.kpiHint}>{shareOf(current, total)}% de la deuda</span>
        </div>
        <div className={`${styles.kpi} ${overdue > BigInt(0) ? styles.kpiWarn : ''}`}>
          <span className={styles.kpiHead}><span aria-hidden='true' className={styles.kpiDot} style={{ background: 'var(--ap-age-3)' }} />Saldo vencido</span>
          <span className={styles.kpiValue}>{money(summary.overdue)}</span>
          <span className={styles.kpiHint}>{overdue > BigInt(0) ? `${shareOf(overdue, total)}% de la deuda` : 'Sin vencimientos'}</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiHead}><span aria-hidden='true' className={styles.kpiDot} style={{ background: 'var(--ap-advance)' }} />Anticipos disponibles</span>
          <span className={styles.kpiValue}>{money(summary.advances)}</span>
          <span className={styles.kpiHint}>{summary.suppliersWithAdvances > 0 ? `${formatNumber(summary.suppliersWithAdvances)} proveedor(es) · no descontados` : 'Sin anticipos por aplicar'}</span>
        </div>
        <div className={`${styles.kpi} ${summary.unreconciled > 0 ? styles.kpiWarn : ''}`}>
          <span className={styles.kpiHead}>Proveedores con saldo</span>
          <span className={styles.kpiValue}>{formatNumber(summary.suppliersWithBalance)}</span>
          <span className={styles.kpiHint}>{summary.unreconciled > 0 ? `${formatNumber(summary.unreconciled)} con diferencia contable` : 'Conciliados con la contabilidad'}</span>
        </div>
      </section>
      <AgingBar active={bucket} onBucket={onBucket} summary={summary} />
    </>
  )
}

const AgingBar = ({ summary, active, onBucket }: { summary: SupplierPayablesSummary, active: SupplierPayableBucket | null, onBucket: (bucket: SupplierPayableBucket | null) => void }) => {
  const total = minorOf(summary.total)
  const segments = AGING_BUCKETS.map(item => {
    const value = minorOf(summary[item.key])
    return { ...item, value, share: shareOf(value, total), amount: summary[item.key] }
  })
  const toggle = (bucket: SupplierPayableBucket) => onBucket(active === bucket ? null : bucket)
  return (
    <section aria-labelledby='payables-aging-title' className={styles.aging}>
      <div className={styles.agingHead}>
        <span className={styles.agingTitle} id='payables-aging-title'>Antigüedad de la deuda</span>
        <span className={styles.agingCaption}>{total > BigInt(0) ? 'Toca un tramo para filtrar la tabla' : 'Sin saldos pendientes con proveedores'}</span>
      </div>
      {total > BigInt(0) && (
        <div aria-hidden='true' className={styles.agingBar}>
          {segments.filter(segment => segment.value > BigInt(0)).map(segment => (
            <Tooltip key={segment.key} portal position='top' text={`${segment.label}: ${money(segment.amount)} · ${segment.share}% — ${segment.description}`}>
              <button
                className={styles.agingSegment}
                onClick={() => toggle(segment.bucket)}
                style={{ background: segment.color, width: `${Math.max(segment.share, 1)}%` }}
                tabIndex={-1}
                type='button'
              />
            </Tooltip>
          ))}
        </div>
      )}
      {total > BigInt(0) && <ul className={styles.agingLegend}>
        {segments.map(segment => (
          <li key={segment.key}>
            <button
              aria-label={`${segment.label}: ${money(segment.amount)}, ${segment.share}% de la deuda. ${active === segment.bucket ? 'Quitar filtro' : 'Filtrar la tabla'}`}
              aria-pressed={active === segment.bucket}
              className={styles.legendItem}
              disabled={segment.value === BigInt(0) && active !== segment.bucket}
              onClick={() => toggle(segment.bucket)}
              title={segment.description}
              type='button'
            >
              <span className={styles.legendLabel}><span aria-hidden='true' className={styles.kpiDot} style={{ background: segment.color }} />{segment.label}</span>
              <span className={styles.legendValue}>{money(segment.amount)}</span>
              <span className={styles.legendShare}>{segment.share}%</span>
            </button>
          </li>
        ))}
      </ul>}
    </section>
  )
}
