'use client'

import {
  buildRequestedMetricIds,
  buildSalesTrendInsights,
  buildSalesTrendModel,
  type DashboardFilterInput,
  resolveSalesPeriodRange,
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
  Button,
  CollapsibleSection,
  formatTrendChange,
  getNumberCurrency,
  MetricTrendCard,
  type MetricTrendCardBreakdownRow,
  type MetricTrendCardInsight,
  type MetricTrendCardMetric,
  type MetricTrendCardSwitch,
  TrendChart,
  type TrendReferenceLine,
  type TrendSeries,
  type TrendTooltipRow,
  useTrendInspection
} from 'pkg-components'
import {
  useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import {
  formatCount, formatCurrency, formatNumber
} from '../../utils/format'
import {
  FAMILY_LABEL,
  GRANULARITY_NAME,
  type GranularityChoice,
  granularityOptions,
  INTERVAL_NAME,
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
import { useTrendPreferences } from './useTrendPreferences'
import { zoomRange } from './zoom'

/** Indicadores locales sin fuente de costo: el servidor los reemplaza cuando expone rentabilidad. */
const LEGACY_COST_METRICS: ReadonlySet<string> = new Set(['cogs', 'grossProfit'])

/** Indicators whose highest interval is not good news. */
const NOT_BETTER_WHEN_HIGHER: ReadonlySet<SalesMetricId> = new Set<SalesMetricId>(['refunds', 'discounts', 'taxes', 'cogs', 'tips', 'delivery'])

const PRESET_DAYS: Record<string, number> = { day: 1, '15-days': 15, month: 30 }

/** Days asked for, known before the answer; 0 when the filter does not say. */
const daysOfFilter = (filter: DashboardFilterInput | undefined): number => {
  if (filter?.from && filter.to) {return Math.round((Date.parse(filter.to) - Date.parse(filter.from)) / 86_400_000) + 1}
  return PRESET_DAYS[filter?.preset ?? ''] ?? 0
}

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
  /** Changing it reads the figures again, without mounting the chart again. */
  refreshKey?: number
}

/** Indicators always at hand; the rest open from «Todos los indicadores». */
const QUICK_METRICS: ReadonlySet<SalesMetricId> = new Set(['net', 'gross', 'orders', 'averageTicket'])

/** Charts of other units, under the main one: same dates, own scale. */
const SECONDARY_HEIGHT = 92
const SHARED_AXIS_WIDTH = 84

const NO_LABELS: string[] = []

const UNITS: ReadonlyArray<SalesMetric['unit']> = ['money', 'count', 'percent']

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
  density = 'default',
  refreshKey = 0
}: SalesTrendChartProps) => {
  const { settings } = useDateFormat()
  const timezone = settings.timezone
  const locale = settings.locale

  const [period, setPeriod] = useState<PeriodChoice>(defaultPeriod ?? (filter ? HOST_PERIOD : 'today'))
  const [customRange, setCustomRange] = useState({ from: '', to: '' })
  /** Period to go back to after enlarging a stretch of the chart. */
  const [beforeZoom, setBeforeZoom] = useState<{ period: PeriodChoice, customRange: { from: string, to: string } } | null>(null)
  const [chartType, setChartType] = useState<'line' | 'bar'>('line')
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const inspection = useTrendInspection()

  const { view, change, restore, customized } = useTrendPreferences(defaultPeriod)
  const { active, compare, average, mode } = view

  // Past midnight, «Hoy» and the rest of the presets move with the day, also on a screen nobody touches.
  const today = toLocalYMD(new Date(), timezone)
  const [, setDay] = useState(today)
  useEffect(() => {
    const timer = setInterval(() => { setDay(toLocalYMD(new Date(), timezone)) }, 60_000)
    return () => { clearInterval(timer) }
  }, [timezone])
  const ownFilter = useMemo((): DashboardFilterInput | null => {
    const range = period === HOST_PERIOD ? null : resolveSalesPeriodRange(period, today, customRange)
    return range && { preset: 'custom', ...range, timezone }
  }, [period, timezone, customRange, today])
  const activeFilter = period === HOST_PERIOD ? filter : ownFilter ?? undefined
  // A saved detail that does not fit this period (months of one day) gives way to «Auto» without being lost.
  const requestedDays = daysOfFilter(activeFilter)
  const granularity = granularityOptions(requestedDays).some((option) => option.value === view.granularity && option.disabled)
    ? 'auto'
    : view.granularity

  // The server catalog drives the financial metrics. Without it (or without a
  // selection) the request is the previous one and the view is unchanged.
  const [catalog, { error: catalogError, refetch: refetchCatalog }] = useDashboardMetricCatalog()
  const financial = useFinancialSelection(catalog)
  const requestedMetrics = useMemo(
    () => buildRequestedMetricIds(financial.selected, catalog),
    [financial.selected, catalog]
  )
  // Con el catálogo del servidor, costo y utilidad reales salen en el panel financiero y en la
  // tabla de rentabilidad; los indicadores locales equivalentes siempre dirían «No disponible».
  const serverProfitability = catalog.some((definition) => definition.group === 'PROFITABILITY')

  const [trend, {
    loading, error, refetch, refreshing, isOffline, isStale
  }] = useSalesTrend(activeFilter ?? {}, { granularity, skip: !activeFilter, metrics: requestedMetrics, keepOnConnectionError: true })

  const hasFilter = Boolean(activeFilter)
  const seenRefresh = useRef(refreshKey)
  useEffect(() => {
    if (seenRefresh.current === refreshKey) {return}
    seenRefresh.current = refreshKey
    // A failure is already reported by the query state.
    if (hasFilter) {refetch().catch(() => {})}
    if (catalogError) {refetchCatalog().catch(() => {})}
  }, [refreshKey, refetch, hasFilter, catalogError, refetchCatalog])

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
  const hero = primary

  const toggleMetric = useCallback((id: string) => {
    const metricId = id as SalesMetricId
    if (!model?.metrics[metricId]?.available) {return}
    if (!active.includes(metricId)) {change({ active: [...active, metricId] })}
    else if (active.length > 1) {change({ active: active.filter((item) => item !== metricId) })}
  }, [active, change, model])

  const [labels, tooltipLabels, pointKeys] = useMemo((): [string[], string[], string[]] => {
    if (!model) {return [[], [], []]}
    const { buckets, granularity: unit } = model
    // Hours of several days, or months of several years, repeat: they need the day or the year.
    const long = unit === 'hour'
      ? buckets[0]?.slice(0, 10) !== buckets[buckets.length - 1]?.slice(0, 10)
      : unit === 'month' && buckets[0]?.slice(0, 4) !== buckets[buckets.length - 1]?.slice(0, 4)
    return [
      buckets.map((bucket) => bucketAxisLabel(bucket, unit, locale, long)),
      buckets.map((bucket) => bucketTooltipLabel(bucket, unit, locale)),
      buckets.map((bucket) => `${unit}:${bucket}`)
    ]
  }, [model, locale])

  const showBars = allowBars && chartType === 'bar'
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
        // Bars for the leading indicator; what it is compared with stays as lines over them.
        kind: showBars && id === primary?.id ? 'bar' : undefined,
        description: metric.formula,
        formatValue: (value) => formatValue(metric, value)
      }
    })
    if (compare && primary) {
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
  }, [model, active, compare, primary, showBars, formatValue])

  /** Active indicators measured in another unit than the leading one: a small chart per unit. */
  const secondary = useMemo(
    () => UNITS.filter((unit) => unit !== primary?.unit)
      .map((unit) => ({ unit, series: series.filter((item) => item.unit === unit) }))
      .filter((family) => family.series.length > 0),
    [series, primary]
  )

  const insights = useMemo(() => (primary ? buildSalesTrendInsights(trend, primary.id) : null), [trend, primary])
  const averageLine = average && mode === 'interval' && insights !== null
  const referenceLines = useMemo((): TrendReferenceLine[] => (averageLine && insights && primary
    ? [{ id: 'average', label: `Promedio ${formatValue(primary, insights.average)}`, value: insights.average, unit: primary.unit }]
    : []), [averageLine, insights, primary, formatValue])

  /** Context rows of the tooltip: operations of the interval and its share of the total. */
  const getTooltipRows = useCallback((index: number): TrendTooltipRow[] => {
    if (!model || model.statuses[index] === 'future') {return []}
    const rows: TrendTooltipRow[] = []
    const correction = model.corrections[index]
    if (correction?.count > 0) {
      rows.push({ id: 'corrections', label: `Correcciones de ventas (${formatCount(correction.count)}), ya incluidas`, value: formatValue({ unit: 'money' }, correction.amount) })
    }
    const context: SalesMetricId[] = ['orders', 'units', 'averageTicket']
    context.filter((id) => !active.includes(id)).forEach((id) => {
      const metric = model.metrics[id]
      rows.push({ id, label: metric.label, value: formatValue(metric, metric.values[index]) })
    })
    // A share only means something for an additive, non-negative part of a positive total.
    const value = primary?.values[index]
    if (
      primary?.additive && model.mode === 'interval' && typeof value === 'number' &&
      typeof primary.total === 'number' && primary.total > 0 && primary.values.every((item) => item === null || item >= 0)
    ) {
      rows.push({
        id: 'share',
        label: 'Participación en el periodo',
        value: `${formatNumber(Math.round((value / primary.total) * 10000) / 100)} %`
      })
    }
    if (compare && primary && value != null) {
      const previous = primary.previousValues[index]
      if (previous != null) {
        const difference = (Math.round(value * 100) - Math.round(previous * 100)) / 100
        const change = {
          abs: difference,
          pct: previous === 0 ? null : Math.round((difference / Math.abs(previous)) * 10000) / 100,
          direction: difference > 0 ? 'up' as const : difference < 0 ? 'down' as const : 'flat' as const
        }
        rows.push({ id: 'change', label: 'Variación', value: formatTrendChange(change, primary.unit, (amount) => formatValue(primary, amount)) })
      }
    }
    return rows
  }, [model, active, primary, formatValue, compare])

  const chips = useMemo((): MetricTrendCardMetric[] => {
    if (!model) {return []}
    return SALES_METRIC_IDS.filter((id) => !(serverProfitability && LEGACY_COST_METRICS.has(id))).map((id): MetricTrendCardMetric => {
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
        group: metric.group,
        quick: QUICK_METRICS.has(id)
      }
    })
  }, [model, active, formatValue, serverProfitability])

  const breakdown = useMemo((): MetricTrendCardBreakdownRow[] => {
    if (!model || !trend) {return []}
    const { metrics } = model
    const money = (value: number | null) => formatValue({ unit: 'money' }, value)
    const count = (value: number) => formatCount(value)
    // A deduction of zero is shown as zero, not as "− 0".
    const minus = (value: number) => (value > 0 ? `− ${money(value)}` : value < 0 ? `+ ${money(-value)}` : money(0))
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

  // Next to the dates, not among the notes under the chart: these figures may be old.
  const staleText = hasPayload && error
    ? (isOffline ? 'Sin conexión: últimas cifras recibidas' : 'No se pudo actualizar: últimas cifras recibidas')
    : null

  const notices: string[] = []
  if (model && !model.hasSales && model.hasRefunds) {
    notices.push('En este periodo solo hay devoluciones de ventas anteriores: las ventas netas son negativas.')
  }
  // A fall below zero without refunds looks like a mistake unless its cause is stated.
  const correctedBelowZero = model
    ? model.corrections.flatMap((correction, index) => {
      // Only when the correction is what takes it below zero: with refunds besides, the refunds explain it.
      const net = Math.round((model.metrics.net.values[index] ?? 0) * 100)
      return net < 0 && net - Math.round(correction.amount * 100) >= 0 ? [index] : []
    })
    : []
  if (model && mode === 'interval' && correctedBelowZero.length > 0) {
    const where = correctedBelowZero.slice(0, 3).map((index) => tooltipLabels[index]).join('; ')
    notices.push(`Ventas netas negativas por correcciones de ventas (no son devoluciones): ${where}${correctedBelowZero.length > 3 ? ` y ${correctedBelowZero.length - 3} más` : ''}. Cada corrección se cuenta en la fecha en que se hizo.`)
  }

  const delta = hero && hero.available && hero.previousTotal !== null
    ? {
        text: hero.change === null ? 'Sin base de comparación' : `${hero.change > 0 ? '+' : ''}${formatNumber(hero.change)} %`,
        direction: hero.change === null
          ? 'unknown' as const
          : hero.change > 0 ? 'up' as const : hero.change < 0 ? 'down' as const : 'flat' as const,
        tone: 'neutral' as const,
        caption: hero.id === 'averageTicket' ? 'Variación del ticket bruto por pedido' : model?.isPartial ? 'vs. mismo tramo del periodo anterior' : 'vs. periodo anterior'
      }
    : undefined

  const periodOptions = [
    ...(filter ? [{ value: HOST_PERIOD, label: 'Periodo del tablero' }] : []),
    ...SALES_PERIOD_PRESETS.map((preset) => ({ value: preset.id, label: preset.label }))
  ]

  const pinPoint = (index: number) => () => {
    const { index: current, pinned } = inspection.get()
    inspection.set(pinned && current === index ? { index: null, pinned: false } : { index, pinned: true })
  }
  const interval = INTERVAL_NAME[model?.granularity ?? 'day']
  const findings: MetricTrendCardInsight[] = !insights || !primary
    ? []
    : [
        ...(insights.best
          ? [{ id: 'best', label: `${NOT_BETTER_WHEN_HIGHER.has(primary.id) ? 'Mayor' : 'Mejor'} ${interval}`, value: formatValue(primary, insights.best.value), detail: labels[insights.best.index], hint: 'Ver en la gráfica', onSelect: pinPoint(insights.best.index) }]
          : []),
        ...(insights.worst
          ? [{ id: 'worst', label: `Menor ${interval} con actividad`, value: formatValue(primary, insights.worst.value), detail: labels[insights.worst.index], hint: 'Ver en la gráfica', onSelect: pinPoint(insights.worst.index) }]
          : []),
        {
          id: 'average',
          label: `Promedio por ${interval}`,
          value: formatValue(primary, insights.average),
          detail: `Mediana ${formatValue(primary, insights.median)}`,
          hint: `Sobre ${formatCount(insights.intervals)} intervalos completos y terminados, incluidos los que no tuvieron ventas.`
        },
        ...(insights.idleIntervals > 0
          ? [{ id: 'idle', label: 'Sin actividad', value: `${formatCount(insights.idleIntervals)} de ${formatCount(insights.intervals)}`, detail: 'intervalos completos' }]
          : [])
      ]

  const layers: MetricTrendCardSwitch[] = [
    {
      id: PREVIOUS_SERIES_ID,
      label: 'Periodo anterior',
      active: compare,
      onChange: (next) => { change({ compare: next }) },
      hint: (trend?.previousPoints?.length ?? 0) > (model?.buckets.length ?? 0)
        ? 'El periodo anterior es más largo: se dibujan los mismos intervalos que tiene este'
        : model?.isPartial
        ? 'Dibuja el periodo anterior completo; la variación compara solo el tramo equivalente'
        : 'Dibuja el periodo anterior equivalente'
    },
    ...(mode === 'interval' && insights
      ? [{ id: 'average', label: 'Línea de promedio', active: average, onChange: (next: boolean) => { change({ average: next }) }, hint: `Promedio por ${interval} de ${primary?.label ?? ''}` }]
      : [])
  ]

  const selectPeriod = (next: PeriodChoice) => {
    setBeforeZoom(null)
    setPeriod(next)
  }
  const enlarge = (from: number, to: number) => {
    if (!model || !trend) {return}
    const range = zoomRange({ first: model.buckets[from], last: model.buckets[to], granularity: model.granularity }, trend.range)
    if (!range) {return}
    setBeforeZoom((previous) => previous ?? { period, customRange })
    setCustomRange(range)
    setPeriod('custom')
  }
  const leaveZoom = () => {
    if (!beforeZoom) {return}
    setPeriod(beforeZoom.period)
    setCustomRange(beforeZoom.customRange)
    setBeforeZoom(null)
  }

  const requestedLabel = periodOptions.find((option) => option.value === period)?.label
  const emptyChart = !model || model.isEmpty

  /** Other units, under the main chart and on its same dates. */
  const companions = !emptyChart && secondary.map((family) => (
    <section aria-label={FAMILY_LABEL[family.unit]} className={styles.secondary} key={family.unit}>
      <h3 className={styles.familyTitle}>{family.series.map((item) => item.label).join(' · ')}</h3>
      <TrendChart
        ariaLabel={`${FAMILY_LABEL[family.unit]}: ${family.series.map((item) => item.label).join(', ')}`}
        axisWidth={SHARED_AXIS_WIDTH}
        barInset={showBars}
        height={SECONDARY_HEIGHT}
        highlightedSeriesId={highlighted}
        inspection={inspection}
        labels={labels}
        pointKeys={pointKeys}
        pointStatuses={model.statuses}
        refreshing={refreshing}
        series={family.series}
        showLegend={false}
        showTooltip={false}
        showXAxis={false}
        tooltipLabels={tooltipLabels}
      />
    </section>
  ))

  const card = (
    <MetricTrendCard
      actions={beforeZoom && <Button neutral onClick={leaveZoom} size='small'>Salir del acercamiento</Button>}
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
          onChange: (value) => { change({ granularity: value as GranularityChoice }) },
          options: granularityOptions(days)
        },
        {
          label: 'Tipo de valores',
          value: mode,
          onChange: (value) => { change({ mode: value as SalesTrendMode }) },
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
                { value: 'bar', label: 'Barras', hint: 'El indicador principal en barras; los demás, en líneas' }
              ]
            }]
          : [])
      ]}
      description={staleText ?? (model
        ? `Ventas concluidas ${GRANULARITY_NAME[model.granularity]}${mode === 'cumulative' ? ', acumuladas' : ''}`
        : 'Ventas concluidas del periodo')}
      errorMessage={customIncomplete ? undefined : error?.message}
      hero={hero
        ? {
            label: hero.label,
            value: formatValue(hero, hero.total),
            animated: hero.total === null
              ? undefined
              : { amount: hero.total, format: (value: number) => formatValue(hero, value) },
            delta,
            note: [
              // The headline ticket is net per effective sale; the comparison is gross per order on both sides.
              hero.previousTotal === null
                ? ''
                : hero.id === 'averageTicket'
                  ? `Bruto por pedido: ${formatValue(hero, hero.comparableTotal)}, antes ${formatValue(hero, hero.previousTotal)}`
                  : `Anterior: ${formatValue(hero, hero.previousTotal)}`,
              model?.statuses.includes('open') ? 'Incluye el intervalo en curso' : model?.isPartial ? 'Periodo en curso' : ''
            ].filter(Boolean).join(' · ') || undefined
          }
        : undefined}
      insights={findings}
      metrics={chips}
      metricsLayout='picker'
      notice={notices.length > 0 ? notices.join(' ') : undefined}
      onHighlightMetric={setHighlighted}
      onReset={customized ? restore : undefined}
      onRetry={() => { refetch().catch(() => {}) }}
      onToggleMetric={toggleMetric}
      period={{
        value: period,
        options: periodOptions,
        onChange: (value) => { selectPeriod(value as PeriodChoice) },
        customRange: period === 'custom'
          ? { ...customRange, max: today, onChange: (range) => { setBeforeZoom(null); setCustomRange(range) } }
          : undefined
      }}
      periodLabel={periodLabel}
      refreshing={refreshing}
      refreshingLabel={isStale && requestedLabel ? `Actualizando a «${requestedLabel}»…` : 'Actualizando…'}
      status={status}
      switches={hasPayload ? layers : undefined}
      title={title}
    >
      <TrendChart
        ariaLabel={`${title}: ${primary?.label ?? 'sin indicadores'}`}
        axisWidth={secondary.length > 0 ? SHARED_AXIS_WIDTH : undefined}
        belowPlot={companions}
        dataTable
        emptyDescription={customIncomplete
          ? 'Elige la fecha inicial y final del rango.'
          : 'No hay ventas concluidas ni devoluciones confirmadas en el periodo seleccionado.'}
        emptyTitle={customIncomplete ? 'Selecciona un rango de fechas' : 'Sin ventas en este periodo'}
        getTooltipRows={getTooltipRows}
        highlightedSeriesId={highlighted}
        inspection={inspection}
        labels={emptyChart ? NO_LABELS : labels}
        onRangeSelect={enlarge}
        pointKeys={pointKeys}
        pointStatuses={model?.statuses}
        primarySeriesId={active[0]}
        referenceLines={referenceLines}
        refreshing={refreshing}
        series={series}
        showLegend={false}
        tooltipLabels={tooltipLabels}
      />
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
        onRetry={() => { refetch().catch(() => {}) }}
        onToggle={financial.toggle}
        periodLabel={periodLabel}
        pointKeys={pointKeys}
        refreshing={refreshing}
        selected={financial.selected}
        status={financialStatus}
        tooltipLabels={tooltipLabels}
        trend={hasFinancialPayload ? trend : undefined}
        warning={financial.warning}
      />
      {serverProfitability && (density === 'compact'
        ? <CompactProfitability currency={currency} filter={activeFilter} key={refreshKey} />
        : <ProfitabilityTable currency={currency} filter={activeFilter} key={refreshKey} />)}
    </div>
  )
}
