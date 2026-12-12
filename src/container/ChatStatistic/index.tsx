'use client'

import { memo } from 'react'

import { SalesTrendChart } from '../inventory/dashboard/components/SalesTrendChart'
import styles from './styles.module.css'

/**
 * Yearly sales report. It reuses the sales trend card with the current year
 * as default period (monthly granularity), so the figures follow the same
 * rules as the dashboard: concluded sales, refunds by confirmation date and
 * the store timezone, aggregated by the backend.
 *
 * @returns The yearly sales report.
 */
export const ChatStatisticMemo = () => (
  <div className={styles.wrapper}>
    <SalesTrendChart allowBars defaultPeriod='thisYear' title='Ventas del año' />
  </div>
)

export const ChatStatistic = memo(ChatStatisticMemo)

ChatStatistic.displayName = 'ChatStatistic'
