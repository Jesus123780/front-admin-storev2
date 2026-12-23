'use client'

import { type ProductProfitabilityTrendPoint, useProductProfitabilityTrend } from 'npm-pkg-hook'
import {
  MetricTrendCard, type MetricTrendCardMetric, StatusTag, Text, TREND_COLORS, TrendChart, type TrendPointStatus, type TrendSeries
} from 'pkg-components'
import React, { useMemo } from 'react'

import { PROFIT_VERDICT } from '@/components/ProfitVerdict/verdict'

import { moneyOrDash, PROFIT_FORMAT, percentOrDash } from './format'
import styles from './styles.module.css'

/** Por qué un mes con ventas gravadas queda sin datos (el motor no separa la base por producto). */
export const TAXED_MONTH_NOTE = 'Ventas con impuesto: sin base por producto'

/** Meses de la tendencia (el servidor admite hasta 12). */
export const PROFITABILITY_TREND_MONTHS = 6

const MONTH_LABEL = new Intl.DateTimeFormat('es', { month: 'short', year: 'numeric', timeZone: 'UTC' })
/** «AAAA-MM» del comercio → «nov 2026» (a mediodía UTC para no cambiar de mes). */
export const monthLabel = (month: string): string => MONTH_LABEL.format(new Date(`${month}-01T12:00:00.000Z`))

interface TrendModel {
  labels: string[]
  statuses: TrendPointStatus[]
  money: TrendSeries[]
  margin: TrendSeries[]
  chips: MetricTrendCardMetric[]
}

/**
 * Series de la tendencia. Un mes que el motor no pudo calcular queda null (hueco en la línea), nunca cero.
 * @param points - Meses del servidor, el más antiguo primero.
 * @returns Etiquetas, estados y series.
 */
export const buildProfitabilityTrend = (points: readonly ProductProfitabilityTrendPoint[]): TrendModel => {
  const last = points[points.length - 1]
  const money = (value: number) => PROFIT_FORMAT.money(value)

  return {
    labels: points.map(point => monthLabel(point.month)),
    // El último mes es el mes en curso: puede cambiar.
    statuses: points.map((_, index) => (index === points.length - 1 ? 'open' : 'closed')),
    money: [
      { id: 'revenue', label: 'Ingreso sin impuestos', values: points.map(point => point.revenueExTax), color: TREND_COLORS.blue, formatValue: money, missingLabel: 'Sin datos' },
      { id: 'cost', label: 'Costo', values: points.map(point => point.cost), color: TREND_COLORS.amber, dash: 'dashed', formatValue: money, missingLabel: 'Sin datos' },
      { id: 'profit', label: 'Utilidad bruta', values: points.map(point => point.profit), color: TREND_COLORS.green, negativeIsBad: true, formatValue: money, missingLabel: 'Sin datos' }
    ],
    margin: [
      { id: 'margin', label: 'Margen', values: points.map(point => point.marginPct), color: TREND_COLORS.violet, unit: '%', negativeIsBad: true, formatValue: value => PROFIT_FORMAT.percent(value), missingLabel: 'Sin datos' }
    ],
    chips: last
      ? [
          { id: 'revenue', label: 'Ingreso', value: moneyOrDash(last.revenueExTax), color: TREND_COLORS.blue, selectable: false },
          { id: 'cost', label: 'Costo', value: moneyOrDash(last.cost), color: TREND_COLORS.amber, dash: 'dashed', selectable: false },
          { id: 'profit', label: 'Utilidad', value: moneyOrDash(last.profit), color: TREND_COLORS.green, selectable: false, loss: last.profit !== null && last.profit < 0 },
          { id: 'margin', label: 'Margen', value: percentOrDash(last.marginPct), color: TREND_COLORS.violet, selectable: false, loss: last.marginPct !== null && last.marginPct < 0 }
        ]
      : []
  }
}

interface ProductProfitabilityTrendProps {
  productId: string | null | undefined
}

/**
 * Rentabilidad mensual del producto (mismo motor que el diagnóstico): ingreso sin impuestos, costo, utilidad,
 * margen y veredicto por mes civil del comercio.
 * @param root0 - Props.
 * @param root0.productId - Producto.
 * @returns Tarjeta de tendencia.
 */
export const ProductProfitabilityTrend: React.FC<ProductProfitabilityTrendProps> = ({ productId }) => {
  const [points, { loading, error, refetch }] = useProductProfitabilityTrend(productId, { months: PROFITABILITY_TREND_MONTHS })
  const model = useMemo(() => buildProfitabilityTrend(points), [points])
  const status = loading && points.length === 0 ? 'loading' : error && points.length === 0 ? 'error' : 'ready'
  const verdictRow = (index: number) => {
    const point = points[index]

    if (!point) {return []}
    const rows = [{ id: 'verdict', label: 'Veredicto', value: PROFIT_VERDICT[point.verdict].label }]

    return point.taxedPeriod && point.revenueExTax === null ? [...rows, { id: 'taxed', label: 'Nota', value: TAXED_MONTH_NOTE }] : rows
  }

  return (
    <MetricTrendCard
      description='Ingreso sin impuestos, costo de ventas y utilidad bruta por mes. El mes en curso aún puede cambiar; un mes sin datos queda en blanco, no en cero.'
      errorMessage='No fue posible cargar la tendencia de rentabilidad.'
      metrics={model.chips}
      periodLabel={`Últimos ${PROFITABILITY_TREND_MONTHS} meses`}
      refreshing={loading && points.length > 0}
      status={status}
      title='Rentabilidad por mes'
      onRetry={() => { void refetch().catch(() => undefined) }}
    >
      <div className={styles.trend}>
        <TrendChart
          ariaLabel='Ingreso sin impuestos, costo y utilidad bruta por mes'
          emptyDescription='Sin ventas del producto en los últimos meses.'
          emptyTitle='Sin datos de rentabilidad'
          getTooltipRows={verdictRow}
          labels={model.labels}
          pointStatuses={model.statuses}
          primarySeriesId='profit'
          series={model.money}
        />
        <TrendChart
          ariaLabel='Margen bruto por mes'
          emptyDescription='Sin margen calculable en los últimos meses.'
          emptyTitle='Sin margen calculable'
          formatAxisValue={value => PROFIT_FORMAT.percent(value)}
          getTooltipRows={verdictRow}
          height={160}
          labels={model.labels}
          pointStatuses={model.statuses}
          series={model.margin}
        />
        {points.some(point => point.taxedPeriod && point.revenueExTax === null) && (
          <Text as='p' color='gray-dark' size='xs'>Los meses con ventas gravadas quedan sin datos: el ingreso sin impuestos por producto aún no se puede separar.</Text>
        )}
        {/* Seis «Sin datos» seguidos no dicen nada que la gráfica vacía no diga ya. */}
        {points.some(point => point.verdict !== 'UNKNOWN') && (
        <ul aria-label='Veredicto por mes' className={styles.verdicts}>
          {points.map((point, index) => (
            <li className={styles.verdict} key={point.month}>
              <Text color='gray-dark' size='xs'>{model.labels[index]}</Text>
              <StatusTag label={PROFIT_VERDICT[point.verdict].label} size='sm' tone={PROFIT_VERDICT[point.verdict].tone} />
            </li>
          ))}
        </ul>
        )}
      </div>
    </MetricTrendCard>
  )
}
