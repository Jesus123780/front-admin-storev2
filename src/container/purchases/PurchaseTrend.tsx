'use client'

import {
type ActiveFilterItem,   ActiveFilters, ContextualEmptyState, type ContextualEmptyStateAction, formatExactMoney, getNumberLocale, MetricTrendCard,
  type MetricTrendCardMetric, numberFormat, type ReportDatePresetKey, ReportDateRangePicker, reportPresetLabel, resolvePreset, TREND_COLORS, TrendChart,
  type TrendPointStatus
} from 'pkg-components'
import { useMemo, useState } from 'react'

import { bucketTooltipLabel } from '../inventory/dashboard/components/SalesTrendChart/labels'
import { SupplierCombobox } from './components/SupplierCombobox'
import {
  daysBetween, mediumDate, shortDate
} from './invoices/invoice-format'
import { comparePeriods } from './invoices/invoice-kpis'
import {
  autoGranularity, bucketPurchaseTrend, bucketRange, type DayRange, hasTrendMovements, type PurchaseGranularity, type PurchaseTrendDay
} from './purchase-trend-buckets'
import styles from './PurchaseTrend.module.css'

export interface PurchaseTrendRange { from: string, to: string, preset: ReportDatePresetKey }

export interface PurchaseTrendSupplier { id: string, name: string }

export interface PurchaseTrendData {
  items: readonly PurchaseTrendDay[]
  total: string
  purchases: string
  credits: string
  loading: boolean
  errorMessage: string | null
  refetch: () => unknown
}

/** Periodo anterior de la misma duración, ya consultado. */
export interface PurchaseTrendPrevious extends DayRange {
  data: PurchaseTrendData
}

interface PurchaseTrendProps {
  range: PurchaseTrendRange
  onRangeChange: (range: PurchaseTrendRange) => void
  supplier: PurchaseTrendSupplier | null
  onSupplierChange: (supplier: PurchaseTrendSupplier | null) => void
  /** Sin permiso de consultar terceros no se ofrece el filtro de proveedor. */
  canFilterSupplier: boolean
  today: string
  trend: PurchaseTrendData
  previous: PurchaseTrendPrevious | null
  /** El comercio tiene alguna factura registrada; `null` mientras no se sabe. */
  storeHasPurchases: boolean | null
  /** Solo con permiso de registrar facturas. */
  onRegisterPurchase?: () => void
  /** Abre las facturas del intervalo en la tabla (filtro por fecha contable). */
  onExplore?: (range: DayRange, label: string) => void
}

type GranularityChoice = PurchaseGranularity | 'auto'
type EmptyReason = 'no-purchases' | 'period' | 'supplier' | 'error'

export const DEFAULT_TREND_PRESET: ReportDatePresetKey = 'thisMonth'

const GRANULARITY_LABEL: Record<GranularityChoice, string> = { auto: 'Auto', day: 'Día', week: 'Semana', month: 'Mes' }
const EXPLORE_LABEL: Record<PurchaseGranularity, string> = { day: 'Ver las facturas del día', week: 'Ver las facturas de la semana', month: 'Ver las facturas del mes' }
/** Máximo de días del periodo para cada detalle (más puntos no se leen). */
const MAX_DAYS: Record<PurchaseGranularity, number> = { day: 92, week: 400, month: 400 }
const CHOICES: readonly GranularityChoice[] = ['auto', 'day', 'week', 'month']
/** Periodos más amplios que se ofrecen cuando el actual no tiene movimientos (el servidor admite hasta 366 días). */
const WIDER_PRESETS: readonly ReportDatePresetKey[] = ['last3Months', 'last6Months', 'thisYear']

const toDay = (date: Date): string => date.toLocaleDateString('sv-SE')
const fromDay = (value: string): Date => new Date(`${value}T12:00:00`)
const isNegative = (value: string): boolean => value.trim().startsWith('-')
const isZero = (value: string): boolean => /^-?0+(\.0+)?$/.test(value.trim())
const exact = (value: string): string => formatExactMoney(value, { hideZeroCents: true })
const money = (value: number): string => String(numberFormat(value) ?? '')

/**
 * Tendencia de compras: facturas menos notas crédito por fecha contable (no es el saldo de cuentas por pagar).
 * Mismo lenguaje visual del dashboard de ventas (MetricTrendCard + TrendChart). Las cifras vienen exactas del servidor;
 * aquí solo se agrupan para dibujar y se comparan contra el periodo anterior cuando este tiene movimientos.
 * @param props
 * @returns Tarjeta de tendencia.
 */
export const PurchaseTrend = ({
  range, onRangeChange, supplier, onSupplierChange, canFilterSupplier, today, trend, previous, storeHasPurchases, onRegisterPurchase, onExplore
}: PurchaseTrendProps) => {
  const [choice, setChoice] = useState<GranularityChoice>('auto')
  const [hidden, setHidden] = useState<readonly string[]>([])
  const days = daysBetween(range.from, range.to) + 1
  const granularity = choice === 'auto' || days > MAX_DAYS[choice] ? autoGranularity(days) : choice
  const locale = getNumberLocale()
  const buckets = useMemo(() => bucketPurchaseTrend(trend.items, granularity), [granularity, trend.items])
  // Eje compacto: «18 dic» por día o semana (lunes), «dic 2026» por mes.
  const labels = useMemo(() => buckets.keys.map(key => (granularity === 'month' ? mediumDate(`${key}-01`).split(' ').slice(1).join(' ') : shortDate(key))), [buckets.keys, granularity])
  const tooltipLabels = useMemo(() => buckets.keys.map(key => bucketTooltipLabel(key, granularity, locale)), [buckets.keys, granularity, locale])
  const firstLoad = trend.loading && trend.items.length === 0
  const ready = !firstLoad && !trend.errorMessage

  // Comparación solo con datos fiables: el periodo anterior cargó sin error y tuvo movimientos.
  const previousData = previous?.data ?? null
  const comparable = Boolean(previousData && !previousData.loading && !previousData.errorMessage && hasTrendMovements(previousData.items))
  const previousBuckets = useMemo(() => (comparable && previousData ? bucketPurchaseTrend(previousData.items, granularity) : null), [comparable, granularity, previousData])
  // En el tooltip solo si los intervalos se corresponden uno a uno.
  const alignedPrevious = previousBuckets && previousBuckets.keys.length === buckets.keys.length ? previousBuckets : null

  const hasCredits = !isZero(trend.credits)
  const hiddenSeries = hasCredits ? hidden : [...hidden, 'credits']
  const toggle = (id: string) => setHidden(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]))

  // El intervalo que contiene hoy sigue abierto: puede recibir más documentos.
  const pointStatuses = useMemo<TrendPointStatus[] | undefined>(
    () => (range.to === today && buckets.keys.length > 0 ? buckets.keys.map((_, index) => (index === buckets.keys.length - 1 ? 'open' : 'closed')) : undefined),
    [buckets.keys, range.to, today]
  )

  // Misma comparación que la tarjeta de compras netas: sin base fiable (anterior ≤ 0 o actual negativo) no se muestra.
  const delta = useMemo(() => {
    if (!comparable || !previous || !previousData) {return undefined}
    const comparison = comparePeriods(trend.total, previousData.total, previous)
    return comparison ? { text: comparison.label, direction: comparison.direction, tone: 'neutral' as const } : undefined
  }, [comparable, previous, previousData, trend.total])

  const metrics: MetricTrendCardMetric[] = [
    { id: 'purchases', label: 'Compras brutas', value: exact(trend.purchases), color: TREND_COLORS.green, dash: 'dotted', active: !hiddenSeries.includes('purchases'), hint: 'Facturas registradas del periodo (sin anuladas)' },
    {
      id: 'credits',
      label: 'Notas crédito',
      value: hasCredits ? `−${exact(trend.credits)}` : exact(trend.credits),
      color: TREND_COLORS.red,
      dash: 'dashed',
      active: !hiddenSeries.includes('credits'),
      disabled: !hasCredits,
      hint: hasCredits ? 'Restan de las compras del periodo' : 'Sin notas crédito en el periodo'
    }
  ]

  // Filtros activos: periodo distinto al predeterminado y proveedor.
  const resetPeriod = () => {
    const base = resolvePreset(DEFAULT_TREND_PRESET, fromDay(today))
    onRangeChange({ from: toDay(base.startDate), to: toDay(base.endDate), preset: DEFAULT_TREND_PRESET })
  }
  const filterItems: ActiveFilterItem[] = []
  if (range.preset !== DEFAULT_TREND_PRESET) {
    filterItems.push({ id: 'period', label: 'Periodo', value: range.preset === 'custom' ? `${mediumDate(range.from)} – ${mediumDate(range.to)}` : reportPresetLabel(range.preset), onRemove: resetPeriod })
  }
  if (supplier) {filterItems.push({ id: 'supplier', label: 'Proveedor', value: supplier.name, onRemove: () => onSupplierChange(null) })}
  const clearAll = () => { resetPeriod(); onSupplierChange(null) }

  // Periodo más amplio sugerido: el primero que empieza antes del actual.
  const wider = WIDER_PRESETS.map(preset => ({ preset, ...resolvePreset(preset, fromDay(today)) })).find(option => toDay(option.startDate) < range.from)
  const widen: ContextualEmptyStateAction | null = wider
    ? { id: 'widen', label: `Ver ${reportPresetLabel(wider.preset).toLowerCase()}`, icon: 'IconCalendar', onClick: () => onRangeChange({ from: toDay(wider.startDate), to: toDay(wider.endDate), preset: wider.preset }) }
    : null

  const emptyReason: EmptyReason | null = trend.errorMessage
    ? 'error'
    : !ready || buckets.hasMovements
      ? null
      : supplier ? 'supplier' : storeHasPurchases === false ? 'no-purchases' : 'period'

  const periodText = `entre el ${mediumDate(range.from)} y el ${mediumDate(range.to)}`
  const clearAction: ContextualEmptyStateAction[] = filterItems.length > 0 ? [{ id: 'clear', label: 'Limpiar filtros', variant: 'link', onClick: clearAll }] : []
  const emptyState = (() => {
    switch (emptyReason) {
      case 'error':
        return (
          <ContextualEmptyState
            actions={[{ id: 'retry', label: 'Reintentar', icon: 'IconReload', onClick: () => { void trend.refetch() } }, ...clearAction]}
            description='No se muestran cifras sin confirmar. Revisa la conexión e inténtalo de nuevo.'
            footnote={trend.errorMessage}
            icon='IconChartAlert'
            reason='error'
            title='No se pudo consultar la tendencia de compras'
            tone='error'
          />
        )
      case 'no-purchases':
        return (
          <ContextualEmptyState
            actions={onRegisterPurchase ? [{ id: 'register', label: 'Registrar primera compra', icon: 'IconPlus', variant: 'primary', onClick: onRegisterPurchase }] : []}
            description={onRegisterPurchase
              ? 'Registra la factura de un proveedor para ver cómo evolucionan tus compras, las notas crédito y el neto del periodo.'
              : 'Cuando se registre la primera factura de proveedor verás aquí cómo evolucionan las compras.'}
            icon='IconPurchaseTrend'
            reason='no-purchases'
            title='Aún no hay compras registradas'
            tone='info'
          />
        )
      case 'supplier':
        return (
          <ContextualEmptyState
            actions={[
              { id: 'all-suppliers', label: 'Mostrar todos los proveedores', icon: 'IconSupplier', onClick: () => onSupplierChange(null) },
              ...(widen ? [{ ...widen, variant: 'link' as const }] : [])
            ]}
            description={`No hay facturas ni notas crédito de este proveedor ${periodText}.`}
            icon='IconFilterOff'
            reason='supplier'
            title={`${supplier?.name ?? 'El proveedor'} no tiene compras en este periodo`}
            tone='warning'
          />
        )
      case 'period':
        return (
          <ContextualEmptyState
            actions={[
              ...(widen ? [widen] : []),
              ...(range.preset !== DEFAULT_TREND_PRESET ? [{ id: 'reset', label: 'Volver a este mes', variant: 'link' as const, onClick: resetPeriod }] : [])
            ]}
            description={`No hay facturas ni notas crédito ${periodText}.`}
            icon='IconCalendarEmpty'
            reason='period'
            title='Sin compras en este periodo'
          />
        )
      default:
        return null
    }
  })()

  const negative = buckets.hasMovements && isNegative(trend.total)
  // Periodo con compras y notas crédito que se compensan: no es lo mismo que un periodo sin movimientos.
  const netIsZero = buckets.hasMovements && isZero(trend.total)
  const noPreviousNote = !delta && previousData && !previousData.loading && !previousData.errorMessage ? 'Sin base en el periodo anterior para comparar' : undefined

  return (
    <MetricTrendCard
      actions={(
        <div className={styles.toolbar}>
          <div className={styles.picker}>
            <ReportDateRangePicker
              density='compact'
              label=''
              maxDate={fromDay(today)}
              onChange={value => onRangeChange({ from: toDay(value.startDate), to: toDay(value.endDate), preset: value.preset })}
              value={{ startDate: fromDay(range.from), endDate: fromDay(range.to), preset: range.preset }}
            />
          </div>
          {canFilterSupplier && (
            <div className={styles.supplier}>
              <SupplierCombobox
                allowAll
                ariaLabel='Proveedor de la tendencia'
                compact
                name='trend-supplier'
                onChange={(id, found) => onSupplierChange(id ? { id, name: found?.name ?? supplier?.name ?? 'Proveedor seleccionado' } : null)}
                status={null}
                title=''
                value={supplier?.id ?? null}
              />
            </div>
          )}
        </div>
      )}
      className={styles.card}
      controls={buckets.hasMovements
        ? [{
            label: 'Agrupar por',
            value: choice,
            onChange: value => setChoice(value as GranularityChoice),
            options: CHOICES.map(value => {
              const tooLong = value !== 'auto' && days > MAX_DAYS[value]
              return { value, label: GRANULARITY_LABEL[value], disabled: tooLong, hint: tooLong ? 'El periodo es demasiado largo para este detalle' : undefined }
            })
          }]
        : undefined}
      description='Facturas menos notas crédito, por fecha contable'
      expandable={buckets.hasMovements}
      filters={filterItems.length > 0 ? <ActiveFilters items={filterItems} onClearAll={clearAll} /> : undefined}
      hero={buckets.hasMovements && !trend.errorMessage
        ? {
            label: 'Compras netas del periodo',
            value: exact(trend.total),
            delta,
            note: negative ? 'Las notas crédito superan las facturas del periodo' : noPreviousNote
          }
        : undefined}
      icon='IconPurchaseTrend'
      metrics={buckets.hasMovements && !trend.errorMessage ? metrics : undefined}
      notice={netIsZero ? 'Las notas crédito compensan las facturas del periodo: el neto es cero, pero hubo movimientos.' : undefined}
      onToggleMetric={toggle}
      refreshing={trend.loading && !firstLoad}
      status={firstLoad ? 'loading' : 'ready'}
      title='Tendencia de compras'
    >
      {buckets.hasMovements && !trend.errorMessage
        ? (
          <TrendChart
            ariaLabel={`Compras netas, compras brutas y notas crédito por ${GRANULARITY_LABEL[granularity].toLowerCase()}`}
            getPointAction={index => (onExplore && (buckets.purchases[index] ?? 0) > 0 ? EXPLORE_LABEL[granularity] : null)}
            hiddenSeriesIds={hiddenSeries}
            labels={labels}
            onPointSelect={onExplore ? index => onExplore(bucketRange(buckets.keys[index], granularity, range), tooltipLabels[index] ?? labels[index]) : undefined}
            pointStatuses={pointStatuses}
            refreshing={trend.loading}
            series={[
              {
                id: 'net',
                label: 'Compras netas',
                values: buckets.net,
                unit: 'money',
                color: TREND_COLORS.blue,
                area: { opacity: 0.16 },
                formatValue: money,
                description: 'Facturas menos notas crédito',
                previousValues: alignedPrevious?.net
              },
              { id: 'purchases', label: 'Compras brutas', values: buckets.purchases, unit: 'money', color: TREND_COLORS.green, dash: 'dotted', formatValue: money },
              { id: 'credits', label: 'Notas crédito', values: buckets.credits, unit: 'money', color: TREND_COLORS.red, dash: 'dashed', formatValue: money }
            ]}
            showLegend={false}
            tooltipLabels={tooltipLabels}
          />
        )
        : emptyState}
    </MetricTrendCard>
  )
}
