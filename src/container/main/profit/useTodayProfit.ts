'use client'

import { type DashboardFilterInput, useSalesTrend } from 'npm-pkg-hook'
import { useMemo } from 'react'

import { buildTodayProfit, TODAY_PROFIT_METRICS } from './todayProfit'

// Sin zona horaria: el servidor corta «hoy» en la del comercio, igual que las ventas del día.
const TODAY: DashboardFilterInput = { preset: 'day' }

/**
 * Quién la ve: el servidor pide `finance:read` por las métricas de costo y `dashboard:read` por la consulta. Con uno solo
 * respondería siempre con error.
 * @param can - Permisos efectivos de `useAccess`.
 * @returns Si puede consultarla.
 */
export const canReadProfit = (can: (view: string, action?: 'read') => boolean): boolean => can('finance', 'read') && can('dashboard', 'read')

/**
 * Ganancia de hoy. Se refresca sola tras cada venta o devolución: `GetDashboardSalesTrendMetrics` ya está entre
 * las consultas financieras que se releen. Montar solo con `canReadProfit`.
 * @returns Modelo del día y estado de la consulta.
 */
export const useTodayProfit = () => {
  const [trend, { loading, error, refetch }] = useSalesTrend(TODAY, { granularity: 'hour', metrics: TODAY_PROFIT_METRICS })
  const today = useMemo(() => buildTodayProfit(trend), [trend])

  return { today, loading: loading && !today, failed: Boolean(error) && !today, retry: () => { void refetch() } }
}
