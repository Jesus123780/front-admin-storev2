'use client'

import {
 getGlobalStyle, Text, TrendChart 
} from 'pkg-components'
import PropTypes from 'prop-types'
import { useMemo, useState } from 'react'

import { formatCount, formatDate } from '../../utils/format'
import styles from './styles.module.css'

const DEFAULT_TIMEZONE = 'America/Bogota'

/**
 * Definition of the three stock movement series rendered by the chart. Each
 * movement maps to a `ChartData` numeric field and a distinct, accessible color
 * so entradas (in), salidas (out) and ajustes (adjustments) stay visually
 * differentiable.
 */
const SERIES_DEFS = [
  { key: 'TotalIn', label: 'Entradas', token: '--color-feedback-success-dark', dash: 'solid' },
  { key: 'TotalRefund', label: 'Devoluciones', token: '--color-secondary-blue', dash: 'dashed' },
  { key: 'TotalOut', label: 'Salidas', token: '--color-campaigns-orange', dash: 'dashed' },
  { key: 'TotalAdjustment', label: 'Ajustes', token: '--color-icons-secondary', dash: 'dotted' }
]

/**
 * Reads an API value as a finite number, keeping its sign. A value that is
 * not a number is unknown (`null`), never a movement of zero.
 *
 * @param {unknown} value - Raw value from the stock-movements hook.
 * @returns {number|null} The number, or null when it is not one.
 */
const toCount = (value) => {
  if (value === null || value === undefined || value === '') { return null }
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

/**
 * Stock movements widget. Renders the three inventory movement types (entradas,
 * salidas, ajustes) as series of the shared `TrendChart` engine from
 * `pkg-components`, keeping the same data source (`useStockMovements`). The
 * totals in the header double as the legend and toggle each series.
 *
 * Counts are whole numbers, so values are formatted with {@link formatCount}
 * (no currency, no decimals). X-axis labels are derived from each point's date
 * in the business timezone.
 *
 * @param {object} props - Component props.
 * @param {Array<{ date: string, TotalIn: number, TotalOut: number, TotalAdjustment: number, TotalRefund?: number }>} props.chartData
 *   - Stock movements per day from `useStockMovements` (already date-filled).
 * @param {string} [props.title] - Panel heading.
 * @param {string} [props.timezone] - IANA timezone for date labels.
 * @param {string} [props.className] - Optional wrapper class.
 * @returns {JSX.Element} The stock movements chart panel.
 */
export const StockMovementsChart = ({
  chartData = [],
  title = 'Entradas y Salidas de Inventario por día',
  timezone = DEFAULT_TIMEZONE,
  className = ''
}) => {
  const [hidden, setHidden] = useState([])

  const toggle = (key) =>
    setHidden((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))

  const { labels, series, totals, hasData } = useMemo(() => {
    const rows = Array.isArray(chartData)
      ? chartData.filter((row) => row && typeof row.date === 'string' && row.date.trim())
      : []

    const nextLabels = rows.map((row) => formatDate(`${row.date}T12:00:00`, {
      timezone,
      dateStyleOptions: { day: '2-digit', month: 'short' }
    }))

    const nextSeries = SERIES_DEFS.map((def) => ({
      id: def.key,
      label: def.label,
      color: getGlobalStyle(def.token),
      dash: def.dash,
      unit: 'count',
      values: rows.map((row) => toCount(row[def.key])),
      formatValue: (value) => formatCount(value)
    }))

    const nextTotals = nextSeries.map((serie) => ({
      key: serie.id,
      label: serie.label,
      color: serie.color,
      total: serie.values.reduce((accumulator, value) => accumulator + (value ?? 0), 0)
    }))

    const anyValue = nextSeries.some((serie) => serie.values.some((value) => value !== null && value !== 0))

    return {
      labels: nextLabels,
      series: nextSeries,
      totals: nextTotals,
      hasData: rows.length > 0 && anyValue
    }
  }, [chartData, timezone])

  return (
    <section
      aria-label='Entradas y salidas de inventario'
      className={`${styles.panel} ${className}`.trim()}
    >
      <header className={styles.header}>
        <div className={styles.headerText}>
          <Text as='h3' className={styles.title} size='lg' weight={700}>
            {title}
          </Text>
          <Text as='p' className={styles.subtitle} size='sm'>
            Entradas, devoluciones, salidas y ajustes de stock por día
          </Text>
        </div>

        {hasData && (
          <ul aria-label='Totales por tipo de movimiento' className={styles.legend}>
            {totals.map((item) => (
              <li className={styles.legendEntry} key={item.key}>
                <button
                  aria-pressed={!hidden.includes(item.key)}
                  className={styles.legendItem}
                  onClick={() => toggle(item.key)}
                  title={hidden.includes(item.key) ? `Mostrar ${item.label}` : `Ocultar ${item.label}`}
                  type='button'
                >
                  <span
                    aria-hidden='true'
                    className={styles.legendDot}
                    style={{ backgroundColor: item.color }}
                  />
                  <Text as='span' className={styles.legendLabel} size='sm'>
                    {item.label}
                  </Text>
                  <Text as='span' className={styles.legendValue} size='sm' weight={700}>
                    {formatCount(item.total)}
                  </Text>
                </button>
              </li>
            ))}
          </ul>
        )}
      </header>

      <TrendChart
        ariaLabel='Gráfico de entradas, devoluciones, salidas y ajustes de inventario'
        emptyDescription='No hay movimientos de inventario para el periodo seleccionado.'
        emptyTitle='Sin movimientos de inventario'
        hiddenSeriesIds={hidden}
        labels={hasData ? labels : []}
        onHiddenSeriesChange={setHidden}
        series={series}
        showLegend={false}
      />
    </section>
  )
}

StockMovementsChart.propTypes = {
  chartData: PropTypes.arrayOf(PropTypes.shape({
    date: PropTypes.string,
    TotalIn: PropTypes.number,
    TotalOut: PropTypes.number,
    TotalAdjustment: PropTypes.number
  })),
  title: PropTypes.string,
  timezone: PropTypes.string,
  className: PropTypes.string
}
