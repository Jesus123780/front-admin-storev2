'use client'

import {
  changeTone,
  type DashboardMetricCoverage,
  type DashboardMetricDefinition,
  type DashboardMetricUnit,
  FINANCIAL_UNIT_LABEL,
  type FinancialMetric,
  groupFinancialMetricsByUnit,
  groupMetricCatalog,
  isCoveragePartial,
  MAX_SERIES_PER_CHART,
  type SalesTrend,
  type SalesTrendModel
} from 'npm-pkg-hook'
import {
  formatTrendChange,
  MetricTrendCard,
  type MetricTrendCardMetric,
  TREND_COLORS,
  TrendChart,
  type TrendSeries,
  type TrendTooltipRow
} from 'pkg-components'
import { useCallback, useMemo } from 'react'

import {
 formatCount, formatCurrency, formatNumber 
} from '../../utils/format'
import {
  FINANCIAL_UNIT_CHART_LABEL,
  financialMetricStyle
} from './financialConfig'
import styles from './financialMetrics.module.css'

const NO_FIGURE = '—'
const PREVIOUS_ID = 'previous'

const KIND = { LINE: 'line', BAR: 'bar', AREA: 'area' } as const

interface FinancialMetricsPanelProps {
  catalog: readonly DashboardMetricDefinition[]
  selected: readonly string[]
  onToggle: (id: string) => void
  /** Last selection warning (e.g. too many series in one chart). */
  warning: string | null
  model: SalesTrendModel | null
  trend: SalesTrend | undefined
  /** Draws the previous period and adds it to the tooltip. */
  compare: boolean
  status: 'ready' | 'loading' | 'error' | 'offline'
  errorMessage?: string
  onRetry: () => void
  refreshing: boolean
  labels: readonly string[]
  /** Identity of each interval, shared with the main chart. */
  pointKeys: readonly string[]
  tooltipLabels: readonly string[]
  currency: string
  periodLabel?: string
  /** `compact` (phones): see MetricTrendCard. */
  density?: 'default' | 'compact'
}

const formatByUnit = (unit: DashboardMetricUnit, value: number | null, currency: string): string => {
  if (value === null) {return NO_FIGURE}
  if (unit === 'MONEY') {return formatCurrency(value, { currency })}
  if (unit === 'PERCENT') {return `${formatNumber(value)} %`}
  return formatCount(value)
}

const coverageText = (coverage: DashboardMetricCoverage): string => {
  const parts = [
    coverage.unitsPct === null ? null : `${formatNumber(coverage.unitsPct)} % de las unidades`,
    coverage.amountPct === null ? null : `${formatNumber(coverage.amountPct)} % del importe`
  ].filter(Boolean)
  const unknown = `${formatCount(coverage.unknownCostUnits)} de ${formatCount(coverage.soldUnits)} unidades vendidas sin costo`
  return `Cobertura de costo: ${parts.length > 0 ? `${parts.join(' y ')}. ` : ''}${unknown}.`
}

/**
 * Financial metrics of the sales trend, driven by the server catalog: grouped
 * selector, one summary card per metric (figure, previous period, variation)
 * and one chart per unit family, so money, counts and percentages never share
 * a vertical scale.
 *
 * Presentational: figures come from `useSalesTrend` (`metrics`) and the
 * definitions (labels, units, sign) from the catalog. A figure the server
 * could not determine is shown as insufficient information, never as zero.
 *
 * @param props - See {@link FinancialMetricsPanelProps}.
 * @returns The financial metrics card.
 */
export const FinancialMetricsPanel = ({
  catalog,
  selected,
  onToggle,
  warning,
  model,
  trend,
  compare,
  status,
  errorMessage,
  onRetry,
  refreshing,
  labels,
  pointKeys,
  tooltipLabels,
  currency,
  periodLabel,
  density = 'default'
}: FinancialMetricsPanelProps) => {
  const coverage = trend?.coverage ?? null
  const partial = isCoveragePartial(coverage)

  const metrics = useMemo(() => {
    const byId = new Map((model?.financial ?? []).map((metric) => [metric.id, metric]))
    return selected.flatMap((id): FinancialMetric[] => {
      const metric = byId.get(id)
      return metric ? [metric] : []
    })
  }, [model, selected])

  const insufficientReason = useCallback((metric: FinancialMetric): string => {
    const costRelated = metric.definition.group === 'PROFITABILITY' || metric.definition.group === 'COSTS'
    if (costRelated && coverage && (coverage.unknownCostUnits > 0 || partial)) {
      return `${coverageText(coverage)} Sin costo conocido no se puede calcular esta métrica.`
    }
    return metric.insufficientReason ?? 'El servidor no pudo determinar esta métrica.'
  }, [coverage, partial])

  const chips = useMemo((): MetricTrendCardMetric[] => {
    const byId = new Map(metrics.map((metric) => [metric.id, metric]))
    return groupMetricCatalog(catalog).flatMap((group) => group.metrics.map((definition): MetricTrendCardMetric => {
      const style = financialMetricStyle(definition.id)
      const metric = byId.get(definition.id)
      const base: MetricTrendCardMetric = {
        id: definition.id,
        label: definition.label,
        value: '',
        color: style.color,
        dash: style.dash,
        active: selected.includes(definition.id),
        selectable: true,
        hint: definition.description,
        group: group.label
      }
      if (!metric) {return base}
      if (!metric.determinable) {return { ...base, insufficient: insufficientReason(metric) }}

      const format = (value: number) => formatByUnit(definition.unit, value, currency)
      const change = metric.changeAbs === null
        ? null
        : { abs: metric.changeAbs, pct: metric.changePct, direction: metric.changeAbs > 0 ? 'up' as const : metric.changeAbs < 0 ? 'down' as const : 'flat' as const }
      return {
        ...base,
        value: formatByUnit(definition.unit, metric.total, currency),
        previous: metric.previous === null ? 'Sin datos' : format(metric.previous),
        loss: definition.negativeIsBad && metric.total !== null && metric.total < 0,
        delta: change
          ? {
              text: formatTrendChange(change, definition.unit, format),
              direction: change.direction,
              tone: changeTone(definition, change.abs)
            }
          : undefined
      }
    }))
  }, [catalog, metrics, selected, currency, insufficientReason])

  const buildSeries = useCallback((metric: FinancialMetric): TrendSeries => {
    const { definition } = metric
    const style = financialMetricStyle(definition.id)
    const components = metric.components
    return {
      id: definition.id,
      label: definition.label,
      description: definition.description,
      values: metric.values,
      previousValues: compare ? metric.previousValues : undefined,
      unit: definition.unit,
      color: style.color,
      dash: style.dash,
      kind: KIND[definition.chart],
      negativeIsBad: definition.negativeIsBad,
      missingLabel: 'Sin datos suficientes',
      formatValue: (value) => formatByUnit(definition.unit, value, currency),
      getComponents: components.length > 0
        ? (index): TrendTooltipRow[] => components.map((component) => ({
            id: component.id,
            label: component.label,
            value: formatByUnit(component.unit, component.values[index] ?? null, currency)
          }))
        : undefined
    }
  }, [compare, currency])

  const families = useMemo(() => groupFinancialMetricsByUnit(metrics), [metrics])

  const announcement = metrics.length === 0
    ? 'Sin métricas seleccionadas'
    : `${metrics.length} ${metrics.length === 1 ? 'métrica seleccionada' : 'métricas seleccionadas'}: ${metrics.map((metric) => metric.definition.label).join(', ')}`

  const notice = partial && coverage ? coverageText(coverage) : undefined

  return (
    <MetricTrendCard
      density={density}
      description='Métricas del catálogo del servidor. Usa el periodo y el intervalo de la tendencia de arriba.'
      errorMessage={errorMessage}
      metrics={chips}
      metricsLayout='picker'
      notice={notice}
      onRetry={onRetry}
      onToggleMetric={onToggle}
      periodLabel={periodLabel}
      refreshing={refreshing}
      status={status}
      title='Métricas financieras'
    >
      <div className={styles.panel}>
        <p aria-live='polite' className={styles.srOnly} role='status'>{announcement}</p>
        {warning && <p className={styles.warning} role='alert'>{warning}</p>}

        {families.length === 0
          ? <p className={styles.empty}>Elige al menos una métrica para ver su gráfica.</p>
          : families.map((family) => {
              const series = family.metrics.map(buildSeries)
              const leader = family.metrics[0]
              if (compare && leader) {
                series.push({
                  id: `${PREVIOUS_ID}-${leader.id}`,
                  label: `${leader.definition.label} · periodo anterior`,
                  values: leader.previousValues,
                  unit: leader.definition.unit,
                  color: TREND_COLORS.muted,
                  dash: 'dashed',
                  area: false,
                  formatValue: (value) => formatByUnit(leader.definition.unit, value, currency)
                })
              }
              return (
                <section aria-label={FINANCIAL_UNIT_CHART_LABEL[family.unit]} className={styles.family} key={family.unit}>
                  <h3 className={styles.familyTitle}>{FINANCIAL_UNIT_LABEL[family.unit]}</h3>
                  <TrendChart
                    dataTable
                    ariaLabel={`${FINANCIAL_UNIT_CHART_LABEL[family.unit]}: ${family.metrics.map((metric) => metric.definition.label).join(', ')}`}
                    emptyDescription='No hay datos para el periodo seleccionado.'
                    emptyTitle='Sin datos en este periodo'
                    labels={labels}
                    pointKeys={pointKeys}
                    maxSeries={MAX_SERIES_PER_CHART + (compare ? 1 : 0)}
                    pointStatuses={model?.statuses}
                    primarySeriesId={leader?.id}
                    refreshing={refreshing}
                    series={series}
                    showLegend={false}
                    tooltipLabels={tooltipLabels}
                  />
                </section>
              )
            })}

        {trend?.notes && trend.notes.length > 0 && (
          <ul aria-label='Notas del servidor' className={styles.notes}>
            {trend.notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        )}
      </div>
    </MetricTrendCard>
  )
}
