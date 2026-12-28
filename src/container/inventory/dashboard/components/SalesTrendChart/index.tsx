'use client'

import {
  buildRequestedMetricIds,
  buildSalesPeriodFilter,
  buildSalesTrendModel,
  type DashboardFilterInput,
  SALES_METRIC_IDS,
  SALES_PERIOD_PRESETS,
  type SalesMetric,
  type SalesMetricId,
  type SalesPeriodPreset,
  type SalesTrendMode,
  toLocalYMD,
  useDashboardMetricCatalog,
  useDateFormat,
  useSalesTrend
} from 'npm-pkg-hook'
import {
  BarChat,
  CollapsibleSection,
  getNumberCurrency,
  MetricTrendCard,
  type MetricTrendCardBreakdownRow,
  type MetricTrendCardMetric,
  TrendChart,
  type TrendSeries,
  type TrendTooltipRow
} from 'pkg-components'
import {
  useCallback, useMemo, useState
} from 'react'

import {
  formatCount, formatCurrency, formatNumber
} from '../../utils/format'
import {
  GRANULARITY_NAME,
  type GranularityChoice,
  granularityOptions,
  METRIC_STYLE,
  PREVIOUS_SERIES_ID,
  PREVIOUS_STYLE
} from './config'
import styles from './financialMetrics.module.css'
import { FinancialMetricsPanel } from './FinancialMetricsPanel'
import {
  bucketAxisLabel, bucketTooltipLabel, rangeDays, rangeLabel
} from './labels'
import { ProfitabilityTable } from './ProfitabilityTable'
import { useFinancialSelection } from './useFinancialSelection'

/** Indicadores locales sin fuente de costo: el servidor los reemplaza cuando expone rentabilidad. */
const LEGACY_COST_METRICS: ReadonlySet<string> = new Set(['cogs', 'grossProfit'])

/** The period is owned by the host screen (the dashboard's global filter). */
const HOST_PERIOD = 'host'

type PeriodChoice = SalesPeriodPreset | typeof HOST_PERIOD

interface SalesTrendChartProps {
  /**
   * Period owned by the host screen. When present it is the default period
   * ("Periodo del tablero") and the card can still switch to its own presets.
   */
  filter?: DashboardFilterInput
  /** ISO currency code for monetary values. */
  currency?: string
  /** Period used when the card owns it. Default: host filter, else today. */
  defaultPeriod?: SalesPeriodPreset
  title?: string
  /** Offers a lines/bars switch. Bars show the leading indicator only. */
  allowBars?: boolean
  /** `compact` (phones): chart right after the main figure, indicators and options folded. */
  density?: 'default' | 'compact'
}

const DEFAULT_ACTIVE: readonly SalesMetricId[] = ['net']

/**
 * Phones: the per-product profitability table is wide and has its own query, so it is
 * mounted (and fetched) only when opened, and kept afterwards.
 */
const CompactProfitability = ({ currency, filter }: { currency: string, filter: DashboardFilterInput | undefined }) => {
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)
  return (
    <CollapsibleSection
      icon='IconChart'
      onOpenChange={(next) => { setOpen(next); if (next) {setOpened(true)} }}
      open={open}
      subtitle='Utilidad bruta, margen y markup por producto o categoría.'
      title='Rentabilidad por producto'
    >
      {opened ? <ProfitabilityTable currency={currency} filter={filter} /> : null}
    </CollapsibleSection>
  )
}

/**
 * Sales trend: every sales indicator backed by the system on one time scale.
 *
 * This container only consumes data and configures the metrics: figures and
 * business rules come from the backend (`useSalesTrend`), the adaptation to
 * series from `buildSalesTrendModel`, and all the drawing from `pkg-components`
 * (`MetricTrendCard` + `TrendChart`). Toggling indicators, the comparison or
 * the interval/accumulated view never refetches.
 *
 * @param props - See {@link SalesTrendChartProps}.
 * @returns The sales trend card.
 */
export const SalesTrendChart = ({
  filter,
  currency = getNumberCurrency(),
  defaultPeriod,
  title = 'Tendencia de ventas',
  allowBars = false,
  density = 'default'
}: SalesTrendChartProps) => {
  const { settings } = useDateFormat()
  const timezone = settings.timezone
  const locale = settings.locale

  const [period, setPeriod] = useState<PeriodChoice>(defaultPeriod ?? (filter ? HOST_PERIOD : 'today'))
  const [customRange, setCustomRange] = useState({ from: '', to: '' })
  const [granularity, setGranularity] = useState<GranularityChoice>('auto')
  const [mode, setMode] = useState<SalesTrendMode>('interval')
  const [active, setActive] = useState<readonly SalesMetricId[]>(DEFAULT_ACTIVE)
  const [compare, setCompare] = useState(false)
  const [chartType, setChartType] = useState<'line' | 'bar'>('line')

  const ownFilter = useMemo(
    () => (period === HOST_PERIOD ? null : buildSalesPeriodFilter(period, { timezone, customRange })),
    [period, timezone, customRange]
  )
  const activeFilter = period === HOST_PERIOD ? filter : ownFilter ?? undefined

  // The server catalog drives the financial metrics. Without it (or without a
  // selection) the request is the previous one and the view is unchanged.
  const [catalog] = useDashboardMetricCatalog()
  const financial = useFinancialSelection(catalog)
  const requestedMetrics = useMemo(
    () => buildRequestedMetricIds(financial.selected, catalog),
    [financial.selected, catalog]
  )
  // Con el catálogo del servidor, costo y utilidad reales salen en el panel financiero y en la
  // tabla de rentabilidad; los indicadores locales equivalentes siempre dirían «No disponible».
  const serverProfitability = catalog.some((definition) => definition.group === 'PROFITABILITY')

  const [trend, {
    loading, error, refetch, refreshing, isOffline
  }] = useSalesTrend(activeFilter ?? {}, { granularity, skip: !activeFilter, metrics: requestedMetrics })

  // A payload fetched before the metrics were requested carries none: do not read it as "no figure".
  const hasFinancialPayload = Array.isArray(trend?.metrics)
  const model = useMemo(
    () => buildSalesTrendModel(trend, mode, catalog, hasFinancialPayload ? requestedMetrics : []),
    [trend, mode, catalog, hasFinancialPayload, requestedMetrics]
  )

  const formatValue = useCallback((metric: Pick<SalesMetric, 'unit'>, value: number | null): string => {
    if (value === null) {return '—'}
    if (metric.unit === 'money') {return formatCurrency(value, { currency })}
    if (metric.unit === 'percent') {return `${formatNumber(value)} %`}
    return formatCount(value)
  }, [currency])

  // The first active indicator leads: it owns the scale, the gradient and the hero.
  const primary = model ? model.metrics[active[0] ?? 'net'] : null
  const hero = model ? model.metrics[active[0] ?? 'net'] : null

  const toggleMetric = useCallback((id: string) => {
    if (id === PREVIOUS_SERIES_ID) {
      setCompare((value) => !value)
      return
    }
    if (!model) {return}
    const metricId = id as SalesMetricId
    const metric = model.metrics[metricId]
    if (!metric?.available) {return}

    setActive((current) => {
      if (current.includes(metricId)) {return current.filter((item) => item !== metricId)}
      const leader = current[0] ? model.metrics[current[0]] : null
      // Another unit of measure: it takes over the scale instead of sharing it.
      if (leader && leader.unit !== metric.unit) {
        return [metricId, ...current.filter((item) => model.metrics[item].unit === metric.unit)]
      }
      return [...current, metricId]
    })
  }, [model])

  const labels = useMemo(
    () => (model ? model.buckets.map((bucket) => bucketAxisLabel(bucket, model.granularity, locale)) : []),
    [model, locale]
  )
  const tooltipLabels = useMemo(
    () => (model ? model.buckets.map((bucket) => bucketTooltipLabel(bucket, model.granularity, locale)) : []),
    [model, locale]
  )

  const series = useMemo((): TrendSeries[] => {
    if (!model) {return []}
    const items = active.map((id): TrendSeries => {
      const metric = model.metrics[id]
      return {
        id,
        label: metric.label,
        values: metric.values,
        unit: metric.unit,
        color: METRIC_STYLE[id].color,
        dash: METRIC_STYLE[id].dash,
        description: metric.formula,
        formatValue: (value) => formatValue(metric, value)
      }
    })
    if (compare && primary && active.length > 0) {
      items.push({
        id: PREVIOUS_SERIES_ID,
        label: `${primary.label} · periodo anterior`,
        values: primary.previousValues,
        unit: primary.unit,
        color: PREVIOUS_STYLE.color,
        dash: PREVIOUS_STYLE.dash,
        area: false,
        formatValue: (value) => formatValue(primary, value)
      })
    }
    return items
  }, [model, active, compare, primary, formatValue])

  /** Context rows of the tooltip: operations of the interval and its share of the total. */
  const getTooltipRows = useCallback((index: number): TrendTooltipRow[] => {
    if (!model || model.statuses[index] === 'future') {return []}
    const rows: TrendTooltipRow[] = []
    const context: SalesMetricId[] = ['orders', 'units', 'averageTicket']
    context.filter((id) => !active.includes(id)).forEach((id) => {
      const metric = model.metrics[id]
      rows.push({ id, label: metric.label, value: formatValue(metric, metric.values[index]) })
    })
    // A share only means something for an additive, non-negative part of a positive total.
    const value = primary?.values[index]
    if (
      primary?.additive && model.mode === 'interval' && typeof value === 'number' && value >= 0 &&
      typeof primary.total === 'number' && primary.total > 0
    ) {
      rows.push({
        id: 'share',
        label: 'Participación en el periodo',
        value: `${formatNumber(Math.round((value / primary.total) * 10000) / 100)} %`
      })
    }
    return rows
  }, [model, active, primary, formatValue])

  const chips = useMemo((): MetricTrendCardMetric[] => {
    if (!model) {return []}
    const items = SALES_METRIC_IDS.filter((id) => !(serverProfitability && LEGACY_COST_METRICS.has(id))).map((id): MetricTrendCardMetric => {
      const metric = model.metrics[id]
      return {
        id,
        label: metric.label,
        value: metric.available ? formatValue(metric, metric.total) : 'No disponible',
        color: METRIC_STYLE[id].color,
        dash: METRIC_STYLE[id].dash,
        active: active.includes(id),
        selectable: metric.available,
        hint: metric.available ? metric.formula : metric.unavailableReason,
        group: metric.group
      }
    })
    if (primary) {
      items.push({
        id: PREVIOUS_SERIES_ID,
        label: 'Periodo anterior',
        value: formatValue(primary, primary.previousTotal),
        color: PREVIOUS_STYLE.color,
        dash: PREVIOUS_STYLE.dash,
        active: compare,
        hint: model.isPartial
          ? `${primary.label} del periodo anterior, hasta el intervalo equivalente al actual`
          : `${primary.label} del periodo anterior equivalente`,
        group: 'Comparación'
      })
    }
    return items
  }, [model, active, compare, primary, formatValue, serverProfitability])

  const breakdown = useMemo((): MetricTrendCardBreakdownRow[] => {
    if (!model || !trend) {return []}
    const { metrics } = model
    const money = (value: number | null) => formatValue({ unit: 'money' }, value)
    const count = (value: number) => formatCount(value)
    // A deduction of zero is shown as zero, not as "− 0".
    const minus = (value: number) => (value > 0 ? `− ${money(value)}` : money(value))
    const cents = (value: number) => Math.round(value * 100)
    const corrected = trend.totalCorrectedSales ?? 0
    const corrections = trend.totalCorrections ?? 0
    const listPrice = (cents(trend.totalGrossRevenue) + cents(trend.totalDiscounts)) / 100

    return [
      { id: 'list', label: 'Ventas a precio de lista', value: money(listPrice), formula: 'Ventas brutas + descuentos: valor de lo vendido antes de descontar.' },
      { id: 'discounts', label: 'Descuentos', value: minus(trend.totalDiscounts), formula: metrics.discounts.formula, tone: 'negative' },
      { id: 'gross', label: 'Ventas brutas', value: money(trend.totalGrossRevenue), formula: metrics.gross.formula },
      ...(corrected > 0
        ? [{
            id: 'corrections',
            label: `Correcciones de ventas (${count(corrected)}), ya incluidas`,
            value: corrections < 0 ? `− ${money(-corrections)}` : money(corrections),
            formula: 'Valor final menos valor anterior de las ventas cuyo contenido se corrigió en el periodo. No son devoluciones.',
            tone: 'muted' as const
          }]
        : []),
      { id: 'refunds', label: `Devoluciones confirmadas (${count(trend.totalRefundCount)})`, value: minus(trend.totalRefunds), formula: metrics.refunds.formula, tone: 'negative' },
      { id: 'net', label: 'Ventas netas', value: money(trend.totalRevenue), formula: metrics.net.formula, tone: 'total' },
      { id: 'taxes', label: 'Impuestos recaudados', value: minus(trend.totalTaxes), formula: metrics.taxes.formula, tone: 'negative' },
      { id: 'netExTax', label: 'Ingreso sin impuestos', value: money(metrics.netExTax.total), formula: metrics.netExTax.formula, tone: 'total' },
      ...(serverProfitability
        ? []
        : [
            { id: 'cogs', label: 'Costo de mercancía', value: 'No disponible', formula: metrics.cogs.unavailableReason, tone: 'muted' as const },
            { id: 'grossProfit', label: 'Utilidad bruta', value: 'No disponible', formula: metrics.grossProfit.unavailableReason, tone: 'muted' as const }
          ]),
      { id: 'tips', label: 'Propinas (no son ingreso)', value: money(trend.totalTips), formula: metrics.tips.formula, tone: 'muted' },
      { id: 'delivery', label: 'Domicilios (no son ventas)', value: money(trend.totalDelivery), formula: metrics.delivery.formula, tone: 'muted' },
      { id: 'pending', label: 'Devoluciones pendientes', value: money(trend.pendingRefunds), formula: 'Solicitadas sobre ventas del periodo y aún sin confirmar. No reducen las ventas netas.', tone: 'muted' },
      { id: 'orders', label: 'Pedidos concluidos', value: count(trend.totalGrossOrders), formula: metrics.orders.formula },
      {
        id: 'effective',
        label: 'Ventas efectivas',
        value: count(trend.totalOrders),
        formula: `Pedidos concluidos no devueltos por completo. Devueltas parcialmente: ${count(trend.partiallyRefundedOrders)} (siguen siendo efectivas) · devueltas por completo: ${count(trend.fullyRefundedOrders)}.`
      },
      { id: 'cancelled', label: 'Ventas canceladas', value: count(trend.cancelledOrders), formula: 'Pedidos del periodo cancelados. Nunca cuentan como venta.', tone: 'muted' },
      { id: 'ticket', label: 'Ticket promedio', value: money(trend.averageTicket), formula: 'Neto de las ventas efectivas ÷ cantidad de ventas efectivas del periodo.' },
      { id: 'units', label: 'Unidades vendidas', value: count(trend.totalUnitsSold), formula: metrics.units.formula }
    ]
  }, [model, trend, formatValue, serverProfitability])

  const today = toLocalYMD(new Date(), timezone)
  const days = rangeDays(trend?.range?.startAt, trend?.range?.endAt)
  const hasPayload = Boolean(trend && model)
  const status = hasPayload
    ? 'ready'
    : error
      ? (isOffline ? 'offline' : 'error')
      : (loading ? 'loading' : 'ready')

  const periodLabel = trend?.range
    ? rangeLabel(trend.range.startAt, trend.range.endAt, trend.range.timezone, locale)
    : undefined
  const customIncomplete = period === 'custom' && !ownFilter

  const notices: string[] = []
  if (hasPayload && error) {
    notices.push(isOffline
      ? 'Sin conexión: se muestran las últimas cifras recibidas.'
      : 'No se pudo actualizar: se muestran las últimas cifras recibidas.')
  }
  if (model?.isPartial) {
    notices.push('Periodo en curso: las cifras pueden cambiar y la comparación usa solo los intervalos ya iniciados.')
  }
  if (model && !model.hasSales && model.hasRefunds) {
    notices.push('En este periodo solo hay devoluciones de ventas anteriores: las ventas netas son negativas.')
  }

  const delta = hero && hero.available && hero.previousTotal !== null
    ? {
        text: hero.change === null ? 'Sin base de comparación' : `${hero.change > 0 ? '+' : ''}${formatNumber(hero.change)} %`,
        direction: hero.change === null
          ? 'unknown' as const
          : hero.change > 0 ? 'up' as const : hero.change < 0 ? 'down' as const : 'flat' as const,
        caption: model?.isPartial ? 'vs. mismo tramo del periodo anterior' : 'vs. periodo anterior'
      }
    : undefined

  const periodOptions = [
    ...(filter ? [{ value: HOST_PERIOD, label: 'Periodo del tablero' }] : []),
    ...SALES_PERIOD_PRESETS.map((preset) => ({ value: preset.id, label: preset.label }))
  ]

  const emptyChart = !model || model.isEmpty
  const showBars = allowBars && chartType === 'bar' && !emptyChart && primary !== null && active.length > 0

  const card = (
    <MetricTrendCard
      breakdown={hasPayload
        ? {
            rows: breakdown,
            footnote: `Las ventas se cuentan en la fecha en que se crearon y las devoluciones en la fecha en que se confirmaron (zona horaria ${trend?.range?.timezone ?? timezone}). La comparación usa el periodo anterior equivalente: el mes o año calendario anterior, o el tramo de igual duración en los demás rangos.`
          }
        : undefined}
      density={density}
      controls={[
        {
          label: 'Granularidad',
          value: granularity,
          onChange: (value) => setGranularity(value as GranularityChoice),
          options: granularityOptions(days)
        },
        {
          label: 'Tipo de valores',
          value: mode,
          onChange: (value) => setMode(value as SalesTrendMode),
          options: [
            { value: 'interval', label: 'Por intervalo' },
            { value: 'cumulative', label: 'Acumulado' }
          ]
        },
        ...(allowBars
          ? [{
              label: 'Tipo de gráfica',
              value: chartType,
              onChange: (value: string) => setChartType(value === 'bar' ? 'bar' : 'line'),
              options: [
                { value: 'line', label: 'Líneas' },
                { value: 'bar', label: 'Barras', hint: 'Muestra solo el indicador principal' }
              ]
            }]
          : [])
      ]}
      description={model
        ? `Ventas concluidas ${GRANULARITY_NAME[model.granularity]}${mode === 'cumulative' ? ', acumuladas' : ''}`
        : 'Ventas concluidas del periodo'}
      errorMessage={customIncomplete ? undefined : error?.message}
      hero={hero
        ? {
            label: hero.label,
            value: formatValue(hero, hero.total),
            animated: hero.total === null
              ? undefined
              : { amount: hero.total, format: (value: number) => formatValue(hero, value) },
            delta,
            note: model?.isPartial ? 'Periodo parcial' : undefined
          }
        : undefined}
      metrics={chips}
      notice={notices.length > 0 ? notices.join(' ') : undefined}
      onRetry={() => { void refetch() }}
      onToggleMetric={toggleMetric}
      period={{
        value: period,
        options: periodOptions,
        onChange: (value) => setPeriod(value as PeriodChoice),
        customRange: period === 'custom'
          ? { ...customRange, max: today, onChange: setCustomRange }
          : undefined
      }}
      periodLabel={periodLabel}
      refreshing={refreshing}
      status={status}
      title={title}
    >
      {showBars && primary
        ? (
          <BarChat
            color={METRIC_STYLE[primary.id].color}
            data={{ labels, datasets: [{ label: primary.label, data: primary.values }] }}
            formatValue={(value: number) => formatValue(primary, value)}
            seriesLabel={primary.label}
          />
          )
        : (
        <TrendChart
          ariaLabel={`${title}: ${primary?.label ?? 'sin indicadores'}`}
          emptyDescription={customIncomplete
            ? 'Elige la fecha inicial y final del rango.'
            : 'No hay ventas concluidas ni devoluciones confirmadas en el periodo seleccionado.'}
          emptyTitle={customIncomplete ? 'Selecciona un rango de fechas' : 'Sin ventas en este periodo'}
          getTooltipRows={getTooltipRows}
          labels={emptyChart ? [] : labels}
          pointStatuses={model?.statuses}
          primarySeriesId={active[0]}
          refreshing={refreshing}
          series={series}
          showLegend={false}
          tooltipLabels={tooltipLabels}
        />
          )}
    </MetricTrendCard>
  )

  if (catalog.length === 0) {return card}

  const financialStatus = requestedMetrics.length === 0 || hasFinancialPayload
    ? 'ready'
    : error ? (isOffline ? 'offline' : 'error') : 'loading'

  return (
    <div className={styles.stack}>
      {card}
      <FinancialMetricsPanel
        catalog={catalog}
        compare={compare}
        currency={currency}
        density={density}
        errorMessage={customIncomplete ? undefined : error?.message}
        labels={labels}
        model={model}
        onRetry={() => { void refetch() }}
        onToggle={financial.toggle}
        periodLabel={periodLabel}
        refreshing={refreshing}
        selected={financial.selected}
        status={financialStatus}
        tooltipLabels={tooltipLabels}
        trend={hasFinancialPayload ? trend : undefined}
        warning={financial.warning}
      />
      {serverProfitability && (density === 'compact'
        ? <CompactProfitability currency={currency} filter={activeFilter} />
        : <ProfitabilityTable currency={currency} filter={activeFilter} />)}
    </div>
  )
}
