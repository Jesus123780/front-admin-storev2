'use client'

import type { GoodsReceiptsSummary } from 'npm-pkg-hook'
import {
 formatExactMoney, formatNumber, Skeleton 
} from 'pkg-components'

import styles from '../receipts.module.css'

interface ReceiptsSummaryProps {
  summary: GoodsReceiptsSummary | null
  loading: boolean
  /** Error del resumen: se muestra en lugar de cifras de otros filtros. */
  errorMessage: string | null
  /** Activa el filtro de pendientes (excepción accionable); null si ya está activo o no aplica. */
  onShowPending: (() => void) | null
}

/**
 * Indicadores compactos calculados en el servidor con los mismos filtros de la tabla (sin el estado).
 * Valores exactos del backend: nunca se recalculan en el cliente.
 */
export const ReceiptsSummary = ({ summary, loading, errorMessage, onShowPending }: ReceiptsSummaryProps) => {
  if (errorMessage && !loading) {
    return <p className={styles.stateText} role='alert'>No se pudieron cargar los indicadores: {errorMessage}</p>
  }
  if (!summary) {
    if (!loading) {return null}
    return (
      <div aria-busy='true' aria-label='Cargando indicadores' className={styles.kpis} role='status'>
        {Array.from({ length: 4 }, (_, index) => (
          <div className={styles.kpi} key={index}>
            <Skeleton height={12} width='60%' />
            <Skeleton height={20} width='40%' />
          </div>
        ))}
      </div>
    )
  }
  const pending = summary.pendingUnits > 0
  return (
    <section aria-label='Resumen de recepciones' className={styles.kpis}>
      <div className={styles.kpi}>
        <span className={styles.kpiLabel}>Recepciones registradas</span>
        <span className={styles.kpiValue}>{formatNumber(summary.posted)}</span>
        <span className={styles.kpiHint}>de {formatNumber(summary.total)} en total</span>
      </div>
      <div className={styles.kpi}>
        <span className={styles.kpiLabel}>Recepciones revertidas</span>
        <span className={styles.kpiValue}>{formatNumber(summary.reversed)}</span>
        <span className={styles.kpiHint}>Sin efecto en inventario</span>
      </div>
      <div className={`${styles.kpi} ${pending ? styles.kpiAttention : ''}`}>
        <span className={styles.kpiLabel}>Unidades por facturar</span>
        <span className={styles.kpiValue}>{formatNumber(summary.pendingUnits)}</span>
        {pending && onShowPending
          ? <button className={styles.kpiButton} onClick={onShowPending} type='button'>Ver {formatExactMoney(summary.pendingValue, { hideZeroCents: true })} pendientes</button>
          : <span className={styles.kpiHint}>{pending ? `${formatExactMoney(summary.pendingValue, { hideZeroCents: true })} al costo recibido` : 'Todo facturado o devuelto'}</span>}
      </div>
      <div className={styles.kpi}>
        <span className={styles.kpiLabel}>Valor recibido</span>
        <span className={styles.kpiValue} title={formatExactMoney(summary.receivedValue)}>{formatExactMoney(summary.receivedValue, { hideZeroCents: true })}</span>
        <span className={styles.kpiHint}>Costo de las registradas</span>
      </div>
    </section>
  )
}
