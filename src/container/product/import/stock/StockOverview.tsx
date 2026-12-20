'use client'

import { formatNumber } from 'pkg-components'

import styles from './stock.module.css'

export interface OverviewMetric {
  id: string
  label: string
  value: number | null
  /** Tono semántico del valor: neutral, correcto o pendiente/error. */
  tone?: 'neutral' | 'success' | 'warning' | 'danger'
  hint?: string
  /** Lleva a las filas o a la sección que explican el número. */
  onSelect?: () => void
  active?: boolean
}

/** Resumen compacto: cada indicador con problemas lleva a las filas que lo explican. */
export const StockOverview = ({ metrics }: { metrics: readonly OverviewMetric[] }) => (
  <ul aria-label='Resumen de la importación' className={styles.overview}>
    {metrics.map(metric => {
      const value = metric.value === null ? '…' : formatNumber(metric.value)
      const body = (
        <>
          <span className={styles.metricValue} data-tone={metric.value ? metric.tone ?? 'neutral' : 'neutral'}>{value}</span>
          <span className={styles.metricLabel}>{metric.label}</span>
          {metric.hint && <span className={styles.metricHint}>{metric.hint}</span>}
        </>
      )
      return (
        <li key={metric.id}>
          {metric.onSelect && metric.value
            ? <button aria-pressed={metric.active ?? undefined} className={styles.metric} type='button' onClick={metric.onSelect}>{body}</button>
            : <div className={styles.metric}>{body}</div>}
        </li>
      )
    })}
  </ul>
)
