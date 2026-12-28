'use client'

import type { OrderBoardMetrics } from '../../model/orderBoard'
import styles from './styles.module.css'

interface Props { metrics: OrderBoardMetrics }

/**
 * Compact indicators, all derived from the board model (same grouping as the columns):
 *  - Órdenes: orders in the current query and filters.
 *  - Por gestionar: orders in INTERNAL columns.
 *  - Cobradas sin etapa: orders in the CONCLUIDA column now (paid, no operational stage; fully refunded ones are in DEVUELTAS).
 *    Not «concluidas»: cards in other columns can also show «Cobrada».
 *  - Devueltas: orders in the derived DEVUELTAS column.
 *  - Corregidas: versions replaced by a correction; not part of Órdenes.
 *  - Reembolso pendiente: refund requested, not yet confirmed (money not counted as returned).
 * Zero-value secondary indicators are hidden to keep the line short.
 */
export function OrdersSummary ({ metrics }: Props) {
  const items: Array<{ key: string; label: string; value: number; tone?: 'warning' | 'danger'; always?: boolean }> = [
    { key: 'total', label: metrics.total === 1 ? 'orden' : 'órdenes', value: metrics.total, always: true },
    { key: 'toManage', label: 'por gestionar', value: metrics.toManage, always: true },
    { key: 'concluded', label: metrics.concluded === 1 ? 'cobrada sin etapa' : 'cobradas sin etapa', value: metrics.concluded },
    { key: 'refunded', label: metrics.refunded === 1 ? 'devuelta' : 'devueltas', value: metrics.refunded, tone: 'danger' },
    { key: 'corrected', label: metrics.corrected === 1 ? 'corregida' : 'corregidas', value: metrics.corrected },
    { key: 'refundPending', label: 'con reembolso pendiente', value: metrics.refundPending, tone: 'warning' },
    { key: 'rejected', label: metrics.rejected === 1 ? 'rechazada' : 'rechazadas', value: metrics.rejected }
  ]

  return (
    <ul className={styles.list} aria-label="Resumen de órdenes">
      {items.filter(item => item.always || item.value > 0).map(item => (
        <li key={item.key} className={styles.item} data-tone={item.tone}>
          <strong>{item.value}</strong> {item.label}
        </li>
      ))}
    </ul>
  )
}
