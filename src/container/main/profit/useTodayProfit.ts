'use client'

import { gql, useQuery } from '@apollo/client'
import { useEffect, useMemo, useRef } from 'react'

import { buildTodayProfit, TODAY_PROFIT_METRICS, type TodayProfitTrend } from './todayProfit'

// Consulta propia mientras la versión publicada de npm-pkg-hook todavía solicita
// campos de correcciones que el schema actual de DashboardSalesTrend ya no tiene.
// El nombre se conserva para que refreshFinancialQueries la actualice tras cada venta.
export const GET_TODAY_PROFIT = gql`
  query GetDashboardSalesTrendMetrics($filter: DashboardFilterInput, $metrics: [String!]) {
    getDashboardSalesTrend(filter: $filter, metrics: $metrics) {
      range { endAt }
      metrics { id value }
      coverage { soldUnits unknownCostUnits }
      points { bucket revenue orders refundCount status metrics { id value } }
      previousPoints { bucket revenue orders refundCount status metrics { id value } }
    }
  }
`

// Sin zona horaria: el servidor corta «hoy» en la del comercio, igual que las ventas del día.
const VARIABLES = { filter: { preset: 'day', granularity: 'hour' }, metrics: [...TODAY_PROFIT_METRICS] }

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
  const { data, loading, error, refetch } = useQuery<{ getDashboardSalesTrend: TodayProfitTrend }>(GET_TODAY_PROFIT, {
    variables: VARIABLES,
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true
  })
  const endAt = data?.getDashboardSalesTrend?.range?.endAt
  const expiredEnd = useRef<string | null>(null)
  useEffect(() => {
    if (!endAt) return
    const endMs = Date.parse(endAt)
    if (!Number.isFinite(endMs)) return
    const refreshExpired = () => {
      if (Date.now() < endMs || expiredEnd.current === endAt) return
      expiredEnd.current = endAt
      void refetch()
    }
    const timer = window.setTimeout(refreshExpired, Math.max(0, endMs - Date.now() + 100))
    const onVisible = () => { if (document.visibilityState === 'visible') refreshExpired() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [endAt, refetch])
  // Una respuesta de ayer deja de ser válida al corte de la zona horaria del comercio.
  const expired = Boolean(endAt && Date.now() >= Date.parse(endAt))
  const today = useMemo(() => buildTodayProfit(data?.getDashboardSalesTrend), [data])
  const visibleToday = error || expired ? null : today

  return {
    today: visibleToday,
    loading: (loading || expired) && !error && !visibleToday,
    refreshing: loading && Boolean(visibleToday),
    failed: Boolean(error),
    retry: () => { void refetch() }
  }
}
