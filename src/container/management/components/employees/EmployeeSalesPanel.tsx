'use client'
import { gql, useQuery } from '@apollo/client'
import { getDateFormatter } from 'npm-pkg-hook'
import {
  AlertInfo, Button, FinancialMetricCard, formatExactMoney, RankingChart, SegmentedControl, TREND_COLORS, TrendChart
} from 'pkg-components'
import { useState } from 'react'

import styles from './EmployeeSalesPanel.module.css'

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
  detail: string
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
const percent = (part: number, total: number) => new Intl.NumberFormat('es', {
  style: 'percent', maximumFractionDigits: 1
}).format(total ? part / total : 0)

/**
 * Sales over time, drawn with the shared `TrendChart` engine. The plotted
 * series is the number of sales; the exact amount of each point, when there
 * is one, is read in the tooltip. The data table stays available below.
 */
function TimeChart({ title, points }: { title: string, points: ChartPoint[] }) {
  const hasAmounts = points.some(point => point.amount !== undefined)
  return (
    <div className={styles.chart}>
      <h3>{title}</h3>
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
        height={176}
        labels={points.map(point => point.label)}
        series={[{
          id: 'sales',
          label: 'Ventas',
          values: points.map(point => point.value),
          unit: 'count',
          color: TREND_COLORS.green
        }]}
      />
      <details>
        <summary>Ver datos de {title.toLowerCase()}</summary>
        <ul className={styles.chartData}>
          {points.map(point => <li key={point.label}><span>{point.label}</span><span>{point.detail}</span></li>)}
        </ul>
      </details>
    </div>
  )
}

/**
 * Ranking of categories (products, payment methods, refund reasons), drawn
 * with the shared `RankingChart` from `pkg-components`.
 */
function Ranking({ title, points, empty, color, showShare = false }: {
  title: string
  points: ChartPoint[]
  empty: string
  color: string
  showShare?: boolean
}) {
  return (
    <div className={styles.chart}>
      <h3>{title}</h3>
      <RankingChart
        ariaLabel={title}
        color={color}
        emptyMessage={empty}
        items={points.map(point => ({ label: point.label, value: point.value, detail: point.detail }))}
        showShare={showShare}
      />
    </div>
  )
}

function SalesResults({ result }: { result: Analytics }) {
  if (!result.available) {
    return <AlertInfo type='info' message='Este empleado no tiene una cuenta asociada para atribuirle ventas.' />
  }
  if (result.count === 0) {
    return <AlertInfo type='info' message='No hay ventas con cobro confirmado atribuidas a este empleado en el período.' />
  }

  const { refunds } = result
  return (
    <>
      <p className={styles.caption}>{dateLabel(result.from)} – {dateLabel(result.to)} · {result.timezone}</p>
      <div className={styles.metrics}>
        <FinancialMetricCard label='Ventas atribuidas' value={String(result.count)} />
        <FinancialMetricCard label='Mercancía antes de devoluciones' value={money(result.merchandiseMinor)} />
        <FinancialMetricCard label='Mercancía por venta' value={money(result.averageMinor)} />
        {refunds && <FinancialMetricCard label='Ventas con devolución' value={percent(refunds.sales, result.count)} />}
      </div>
      <div className={styles.charts}>
        <TimeChart title='Ventas por día' points={result.byDay.map(day => ({
          label: dateLabel(day.date),
          value: day.count,
          detail: `${day.count} ventas · ${money(day.amountMinor)}`,
          amount: money(day.amountMinor)
        }))} />
        <TimeChart title='Ventas por hora' points={result.byHour.map(hour => ({
          label: `${String(hour.hour).padStart(2, '0')}:00`, value: hour.count, detail: `${hour.count} ventas`
        }))} />
        <Ranking title='Productos más vendidos' color={TREND_COLORS.green} empty='Sin productos registrados.' points={result.products.map(product => ({
          label: product.label, value: product.count, detail: `${product.count} unidades`
        }))} />
        <Ranking title='Medios de pago' color={TREND_COLORS.blue} showShare empty='Sin medios de pago registrados.' points={result.paymentMethods.map(method => ({
          label: method.label, value: Number(method.amountMinor), detail: money(method.amountMinor)
        }))} />
        {refunds && (
          <Ranking title={`Motivos de devolución · ${refunds.count} · ${money(refunds.amountMinor)}`} color={TREND_COLORS.red}
            empty='Sin devoluciones confirmadas para estas ventas en el período.' points={refunds.reasons.map(reason => ({
              label: reason.label, value: reason.count, detail: `${reason.count} · ${money(reason.amountMinor)}`
            }))} />
        )}
      </div>
    </>
  )
}

export function EmployeeSalesPanel({ eId }: { eId: string }) {
  const [days, setDays] = useState<Period>(30)
  const { data, loading, error, refetch } = useQuery<{ employeeSalesAnalytics: Analytics }>(EMPLOYEE_SALES_ANALYTICS, {
    variables: { eId, days },
    fetchPolicy: 'no-cache',
    context: { queryDeduplication: false }
  })

  return (
    <section className={styles.sales} aria-labelledby='employee-sales-title'>
      <h2 id='employee-sales-title'>Ventas y devoluciones</h2>
      <p className={styles.caption}>Las ventas se atribuyen a quien registró el primer cobro confirmado.</p>
      <div className={styles.periods}>
        <SegmentedControl
          ariaLabel='Período de ventas'
          onChange={value => { setDays(toPeriod(value)) }}
          options={PERIOD_OPTIONS}
          size='sm'
          value={String(days)}
        />
      </div>
      {loading && <p className={styles.caption} role='status'>Cargando estadísticas…</p>}
      {error && (
        <div className={styles.error}>
          <AlertInfo type='error' message='No se pudieron cargar las estadísticas.' />
          <Button type='button' onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</Button>
        </div>
      )}
      {!loading && !error && data && <SalesResults result={data.employeeSalesAnalytics} />}
    </section>
  )
}
