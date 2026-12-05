'use client'

import { gql, useQuery } from '@apollo/client'
import { AlertInfo, formatExactMoney } from 'pkg-components'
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
}

const periods = [7, 30, 90]
const money = (minor: string) => formatExactMoney(BigInt(minor), { currency: 'COP' })
const dateLabel = (date: string) => new Intl.DateTimeFormat('es', {
  day: 'numeric', month: 'short', timeZone: 'UTC'
}).format(new Date(`${date}T00:00:00Z`))
const percent = (part: number, total: number) => new Intl.NumberFormat('es', {
  style: 'percent', maximumFractionDigits: 1
}).format(total ? part / total : 0)

function TimeChart({ title, points }: { title: string, points: ChartPoint[] }) {
  const max = Math.max(1, ...points.map(point => point.value))
  return (
    <div className={styles.chart}>
      <h3>{title}</h3>
      <div className={styles.plot} aria-hidden='true'>
        {points.map(point => (
          <span key={point.label} title={`${point.label} · ${point.detail}`}>
            <span className={styles.column} style={{ height: `${100 * point.value / max}%` }} />
          </span>
        ))}
      </div>
      <div className={styles.axis} aria-hidden='true'>
        <span>{points[0]?.label}</span>
        <span>{points.at(-1)?.label}</span>
      </div>
      <details>
        <summary>Ver datos de {title.toLowerCase()}</summary>
        <ul className={styles.chartData}>
          {points.map(point => <li key={point.label}><span>{point.label}</span><span>{point.detail}</span></li>)}
        </ul>
      </details>
    </div>
  )
}

function Ranking({ title, points, empty }: { title: string, points: ChartPoint[], empty: string }) {
  const max = Math.max(1, ...points.map(point => point.value))
  return (
    <div className={styles.chart}>
      <h3>{title}</h3>
      {!points.length && <p>{empty}</p>}
      <ul className={styles.ranking}>
        {points.map(point => (
          <li key={point.label}>
            <div><span>{point.label}</span><strong>{point.detail}</strong></div>
            <div className={styles.track} aria-hidden='true'>
              <span style={{ width: `${100 * point.value / max}%` }} />
            </div>
          </li>
        ))}
      </ul>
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
      <dl className={styles.metrics}>
        <div><dt>Ventas atribuidas</dt><dd>{result.count}</dd></div>
        <div><dt>Mercancía antes de devoluciones</dt><dd>{money(result.merchandiseMinor)}</dd></div>
        <div><dt>Mercancía por venta</dt><dd>{money(result.averageMinor)}</dd></div>
        {refunds && <div><dt>Ventas con devolución</dt><dd>{percent(refunds.sales, result.count)}</dd></div>}
      </dl>
      <div className={styles.charts}>
        <TimeChart title='Ventas por día' points={result.byDay.map(day => ({
          label: dateLabel(day.date), value: day.count, detail: `${day.count} ventas · ${money(day.amountMinor)}`
        }))} />
        <TimeChart title='Ventas por hora' points={result.byHour.map(hour => ({
          label: `${String(hour.hour).padStart(2, '0')}:00`, value: hour.count, detail: `${hour.count} ventas`
        }))} />
        <Ranking title='Productos más vendidos' empty='Sin productos registrados.' points={result.products.map(product => ({
          label: product.label, value: product.count, detail: `${product.count} unidades`
        }))} />
        <Ranking title='Medios de pago' empty='Sin medios de pago registrados.' points={result.paymentMethods.map(method => ({
          label: method.label, value: Number(method.amountMinor), detail: money(method.amountMinor)
        }))} />
        {refunds && (
          <Ranking title={`Motivos de devolución · ${refunds.count} · ${money(refunds.amountMinor)}`}
            empty='Sin devoluciones confirmadas para estas ventas en el período.' points={refunds.reasons.map(reason => ({
              label: reason.label, value: reason.count, detail: `${reason.count} · ${money(reason.amountMinor)}`
            }))} />
        )}
      </div>
    </>
  )
}

export function EmployeeSalesPanel({ eId }: { eId: string }) {
  const [days, setDays] = useState(30)
  const { data, loading, error, refetch } = useQuery<{ employeeSalesAnalytics: Analytics }>(EMPLOYEE_SALES_ANALYTICS, {
    variables: { eId, days },
    fetchPolicy: 'no-cache',
    context: { queryDeduplication: false }
  })

  return (
    <section className={styles.sales} aria-labelledby='employee-sales-title'>
      <h2 id='employee-sales-title'>Ventas y devoluciones</h2>
      <p className={styles.caption}>Las ventas se atribuyen a quien registró el primer cobro confirmado.</p>
      <div className={styles.periods} role='group' aria-label='Período de ventas'>
        {periods.map(period => (
          <button key={period} type='button' aria-pressed={days === period} onClick={() => setDays(period)}>
            {period} días
          </button>
        ))}
      </div>
      {loading && <p role='status'>Cargando estadísticas…</p>}
      {error && (
        <>
          <AlertInfo type='error' message='No se pudieron cargar las estadísticas.' />
          <button type='button' className={styles.retry} onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</button>
        </>
      )}
      {!loading && !error && data && <SalesResults result={data.employeeSalesAnalytics} />}
    </section>
  )
}
