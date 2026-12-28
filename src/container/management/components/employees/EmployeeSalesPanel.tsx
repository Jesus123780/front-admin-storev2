'use client'
import { gql, useQuery } from '@apollo/client'
import { getDateFormatter } from 'npm-pkg-hook'
import {
  AlertInfo, Button, ContextualEmptyState, FinancialMetricCard, formatExactMoney, Icon, Options, paymentMethodIcon, RankingChart,
  type RankingChartItem, SegmentedControl, Skeleton, TREND_COLORS, TrendChart
} from 'pkg-components'
import { type ReactNode, useState } from 'react'

import styles from './EmployeeSalesPanel.module.css'
import { ProfilePanel } from './ProfilePanel'

export const EMPLOYEE_SALES_ANALYTICS = gql`
  query EmployeeSalesAnalytics($eId: ID!, $days: Int!) {
    employeeSalesAnalytics(eId: $eId, days: $days) {
      available timezone from to count merchandiseMinor averageMinor
      byDay { date count amountMinor }
      byHour { hour count }
      products { label count }
      paymentMethods { label count amountMinor }
      refunds { count sales amountMinor reasons { label count amountMinor } }
    }
  }
`

interface Count { label: string, count: number }
interface MoneyGroup extends Count { amountMinor: string }
interface Analytics {
  available: boolean
  timezone: string
  from: string
  to: string
  count: number
  merchandiseMinor: string
  averageMinor: string
  byDay: Array<{ date: string, count: number, amountMinor: string }>
  byHour: Array<{ hour: number, count: number }>
  products: Count[]
  paymentMethods: MoneyGroup[]
  refunds: { count: number, sales: number, amountMinor: string, reasons: MoneyGroup[] } | null
}

interface ChartPoint {
  label: string
  value: number
  /** Longer label for the tooltip header. */
  longLabel: string
  /** Exact amount of the point, already formatted (shown in the tooltip). */
  amount?: string
}

const PERIODS = [7, 30, 90] as const
type Period = typeof PERIODS[number]
const PERIOD_OPTIONS = PERIODS.map(period => ({ value: String(period), label: `${period} días` }))
const toPeriod = (value: string): Period => PERIODS.find(period => String(period) === value) ?? 30
const money = (minor: string) => formatExactMoney(BigInt(minor), { currency: 'COP' })
// Día civil AAAA-MM-DD en el idioma del comercio ("5 dic"); no se corre por la zona horaria.
const dateLabel = (date: string) => getDateFormatter().formatDateIntl(date, { day: 'numeric', month: 'short' })
const longDateLabel = (date: string) => getDateFormatter().formatDateIntl(date, { weekday: 'long', day: 'numeric', month: 'long' })
const hourLabel = (hour: number) => String(hour).padStart(2, '0')
const quantity = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
/** Up to this many points every one gets a marker; beyond it, only the last. */
const MAX_MARKED_POINTS = 14
const percent = (part: number, total: number) => new Intl.NumberFormat('es', {
  style: 'percent', maximumFractionDigits: 1
}).format(total ? part / total : 0)

/**
 * Sales over time, drawn with the shared `TrendChart` engine. The plotted
 * series is the number of sales; the exact amount of each point, when there
 * is one, is read in the tooltip. Points are joined with straight segments: a
 * curve would suggest sales between two days or hours that nobody registered.
 */
function TimeChart({ title, icon, points }: { title: string, icon: string, points: ChartPoint[] }) {
  const [open, setOpen] = useState(false)
  const hasAmounts = points.some(point => point.amount !== undefined)
  return (
    <div className={styles.block}>
      <h3 className={styles.blockTitle}><Icon color='currentColor' icon={icon} size={16} />{title}</h3>
      <TrendChart
        ariaLabel={title}
        emptyDescription='No hay ventas registradas en el período.'
        emptyTitle='Sin ventas'
        getTooltipRows={hasAmounts
          ? (index) => {
              const amount = points[index]?.amount
              return amount === undefined ? [] : [{ id: 'amount', label: 'Mercancía', value: amount }]
            }
          : undefined}
        labels={points.map(point => point.label)}
        series={[{
          id: 'sales',
          label: 'Ventas',
          values: points.map(point => point.value),
          unit: 'count',
          color: TREND_COLORS.green,
          interpolation: 'linear',
          markers: points.length <= MAX_MARKED_POINTS ? 'all' : 'end',
          strokeWidth: 2.25
        }]}
        tooltipLabels={points.map(point => point.longLabel)}
      />
      <Options
        active={open}
        density='compact'
        handleClick={() => { setOpen(current => !current) }}
        icon='IconListBullet'
        label={`Ver datos de ${title.toLowerCase()}`}
        variant='bordered'
      >
        <div aria-label={`Datos de ${title.toLowerCase()}`} className={styles.dataScroll} role='region' tabIndex={0}>
          <ul className={styles.dataList}>
            {points.map(point => (
              <li data-empty={point.value === 0 || undefined} key={point.label}>
                <span>{point.label}</span>
                <span>{quantity(point.value, 'venta', 'ventas')}</span>
                {point.amount !== undefined && <strong>{point.amount}</strong>}
              </li>
            ))}
          </ul>
        </div>
      </Options>
    </div>
  )
}

/**
 * Ranking of categories (products, payment methods, refund reasons), drawn
 * with the shared `RankingChart` from `pkg-components`.
 */
function Ranking({ title, icon, summary, items, empty, color, numbered = false, showShare = false }: {
  title: string
  icon: string
  /** Totals of the block, at the right of its title. */
  summary?: ReactNode
  items: RankingChartItem[]
  empty: ReactNode
  color: string
  numbered?: boolean
  showShare?: boolean
}) {
  return (
    <div className={styles.block}>
      <div className={styles.blockHead}>
        <h3 className={styles.blockTitle}><Icon color='currentColor' icon={icon} size={16} />{title}</h3>
        {summary}
      </div>
      {items.length === 0
        ? empty
        : <RankingChart ariaLabel={title} color={color} items={items} numbered={numbered} showShare={showShare} />}
    </div>
  )
}

function SalesResults({ result }: { result: Analytics }) {
  if (!result.available) {
    return <ContextualEmptyState icon='IconUser' title='Sin cuenta asociada' description='Este empleado no tiene una cuenta asociada para atribuirle ventas.' />
  }
  if (result.count === 0) {
    return <ContextualEmptyState icon='IconSales' title='Sin ventas en el período' description='No hay ventas con cobro confirmado atribuidas a este empleado en el período.' />
  }

  const { refunds } = result
  return (
    <>
      <div className={styles.metrics}>
        <FinancialMetricCard className={styles.metric} label='Ventas atribuidas' value={String(result.count)} />
        <FinancialMetricCard className={styles.metric} label='Mercancía antes de devoluciones' value={money(result.merchandiseMinor)} />
        <FinancialMetricCard className={styles.metric} label='Mercancía por venta' value={money(result.averageMinor)} />
        {refunds && <FinancialMetricCard className={styles.metric} label='Ventas con devolución' value={percent(refunds.sales, result.count)} />}
      </div>
      <div className={styles.columns}>
        <TimeChart icon='IconCalendar' title='Ventas por día' points={result.byDay.map(day => ({
          label: dateLabel(day.date), longLabel: longDateLabel(day.date), value: day.count, amount: money(day.amountMinor)
        }))} />
        <TimeChart icon='time' title='Ventas por hora' points={result.byHour.map(hour => ({
          label: `${hourLabel(hour.hour)}:00`, longLabel: `${hourLabel(hour.hour)}:00 – ${hourLabel(hour.hour)}:59`, value: hour.count
        }))} />
      </div>
      <div className={styles.columns}>
        <Ranking
          color={TREND_COLORS.green}
          empty={<p className={styles.caption}>Sin productos registrados.</p>}
          icon='IconBox'
          items={result.products.map(product => ({
            label: product.label, value: product.count, detail: quantity(product.count, 'unidad', 'unidades')
          }))}
          numbered
          title='Productos más vendidos'
        />
        <div className={styles.stack}>
          <Ranking
            color={TREND_COLORS.blue}
            empty={<p className={styles.caption}>Sin medios de pago registrados.</p>}
            icon='IconWallet'
            items={result.paymentMethods.map(method => ({
              label: method.label, value: Number(method.amountMinor), detail: money(method.amountMinor), icon: paymentMethodIcon(method.label)
            }))}
            showShare
            title='Medios de pago'
          />
          {refunds && (
            <Ranking
              color={TREND_COLORS.red}
              empty={<ContextualEmptyState className={styles.empty} icon='IconRefund'
                title='Sin devoluciones confirmadas para estas ventas en el período.' />}
              icon='IconRefund'
              items={refunds.reasons.map(reason => ({
                label: reason.label, value: reason.count, detail: quantity(reason.count, 'devolución', 'devoluciones'), secondary: money(reason.amountMinor)
              }))}
              summary={(
                <p className={styles.totals}>
                  <span>{quantity(refunds.count, 'devolución', 'devoluciones')}</span>
                  <strong>{money(refunds.amountMinor)}</strong>
                </p>
              )}
              title='Motivos de devolución'
            />
          )}
        </div>
      </div>
    </>
  )
}

function SalesSkeleton() {
  return (
    <div className={styles.skeleton} role='status'>
      <span className={styles.caption}>Cargando estadísticas…</span>
      <div aria-hidden='true' className={styles.metrics}><Skeleton borderRadius='var(--border-radius-sm)' height={56} numberObject={4} /></div>
      <div aria-hidden='true' className={styles.columns}><Skeleton borderRadius='var(--border-radius-sm)' height={280} numberObject={2} /></div>
    </div>
  )
}

export function EmployeeSalesPanel({ eId }: { eId: string }) {
  const [days, setDays] = useState<Period>(30)
  const { data, previousData, loading, error, refetch } = useQuery<{ employeeSalesAnalytics: Analytics }>(EMPLOYEE_SALES_ANALYTICS, {
    variables: { eId, days },
    fetchPolicy: 'no-cache',
    context: { queryDeduplication: false }
  })

  // While another period loads, the previous figures stay dimmed with their own date range: no jump, no flash.
  const result = (data ?? previousData)?.employeeSalesAnalytics

  return (
    <ProfilePanel
      aside={(
        <SegmentedControl
          ariaLabel='Período de ventas'
          onChange={value => { setDays(toPeriod(value)) }}
          options={PERIOD_OPTIONS}
          size='sm'
          value={String(days)}
        />
      )}
      caption='Las ventas se atribuyen a quien registró el primer cobro confirmado.'
      icon='IconChart'
      title='Ventas y devoluciones'
      titleId='employee-sales-title'
    >
      {loading && !result && <SalesSkeleton />}
      {error && !loading && (
        <div className={styles.error}>
          <AlertInfo type='error' message='No se pudieron cargar las estadísticas.' />
          <Button type='button' onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</Button>
        </div>
      )}
      {result && (loading || !error) && (
        <div aria-busy={loading} className={styles.results}>
          {loading && <span className={styles.srOnly} role='status'>Cargando estadísticas…</span>}
          {result.available && <p className={styles.caption}>{dateLabel(result.from)} – {dateLabel(result.to)} · {result.timezone}</p>}
          <SalesResults result={result} />
        </div>
      )}
    </ProfilePanel>
  )
}
