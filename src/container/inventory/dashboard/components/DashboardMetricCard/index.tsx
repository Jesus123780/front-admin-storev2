'use client'

import Link from 'next/link'
import { CounterAnimation, Icon, Skeleton, Tooltip } from 'pkg-components'

import { formatCount, formatCurrency, formatNumber, formatPercentage, getCurrencySymbol } from '../../utils/format'
import { Sparkline } from '../Sparkline'
import styles from './styles.module.css'

type NumericValue = number | string | null | undefined
interface MetricComparison {
  percentageChange?: NumericValue
  previousValue?: NumericValue
  trend?: string
}
interface BreakdownItem {
  label: string
  value: NumericValue
  negative?: boolean
  currency?: boolean
  hint?: string
}
interface DashboardMetricCardProps {
  label: string
  value?: NumericValue
  iconName: string
  isCurrency?: boolean
  currencySymbol?: string
  metric?: MetricComparison | null
  sparkline?: readonly (number | null)[]
  comparisonLabel?: string
  subtitle?: string
  featured?: boolean
  compact?: boolean
  loading?: boolean
  iconTone?: 'green' | 'blue' | 'purple' | 'rose'
  breakdown?: BreakdownItem[]
  hint?: string
  /** Destino de la tarjeta (p. ej. el listado de la métrica): toda la tarjeta navega. */
  href?: string
  /** Texto visible del enlace («Ver productos»). */
  actionLabel?: string
}

const TREND_META = {
  up: { icon: 'IconUpRightArrow', label: 'al alza' },
  down: { icon: 'IconDownRightArrow', label: 'a la baja' },
  flat: { icon: 'IconMinus', label: 'sin variación' }
}

const isNumeric = (value: unknown): value is number | string => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value))

const MetricHint = ({ label, text }: { label: string, text: string }) => (
  <span className={styles.hint}>
    <Tooltip position='bottom' showArrow={false} text={text}>
      <button aria-label={`Qué significa ${label}`} className={styles.hintButton} type='button'>
        <Icon color='currentColor' icon='IconInfo' size={15} />
      </button>
    </Tooltip>
  </span>
)

export const DashboardMetricCard = ({
  label, value, iconName, isCurrency = false, currencySymbol = getCurrencySymbol(),
  metric = null, sparkline = [], comparisonLabel = '', subtitle = '',
  featured = false, compact = false, loading = false, iconTone = 'green', breakdown = [], hint = '',
  href, actionLabel = 'Ver detalle'
}: DashboardMetricCardProps) => {
  const className = [styles.card, featured && styles.featured, compact && styles.compact, href && styles.linked].filter(Boolean).join(' ')
  if (loading) {
    return (
      <section aria-busy='true' aria-label='Cargando indicador' className={className} data-tone={iconTone}>
        <div className={styles.header}><Skeleton borderRadius='50%' height={38} width={38} /><Skeleton height={14} width='55%' /></div>
        <div className={styles.body}>
          <Skeleton height={compact ? 24 : 34} width={compact ? 44 : '65%'} />
          {featured && <Skeleton height={48} />}
        </div>
        {breakdown.length > 0 && (
          <div aria-hidden='true' className={styles.breakdown}>
            {breakdown.map(item => (
              <div className={styles.breakdownItem} key={item.label}>
                <Skeleton height={14} margin='3px 0' width='65%' />
                <Skeleton height={14} margin='3px 0' width={item.currency || isCurrency ? 86 : 28} />
              </div>
            ))}
          </div>
        )}
        <div className={styles.footer}><Skeleton height={12} width='60%' /></div>
      </section>
    )
  }

  const hasChange = isNumeric(metric?.percentageChange)
  const change = hasChange ? Number(metric?.percentageChange) : 0
  const trend = change > 0 ? 'up' : change < 0 ? 'down' : 'flat'
  const meta = TREND_META[trend]
  const hasSeries = Array.isArray(sparkline) && sparkline.filter(point => typeof point === 'number' && Number.isFinite(point)).length >= 2
  const known = isNumeric(value)
  const negative = known && Number(value) < 0
  const formatted = known ? (isCurrency ? formatNumber(Number(value)) : formatCount(Number(value))) : '—'
  const changeText = formatPercentage(change)
  const showComparison = Boolean(comparisonLabel || hasChange)
  const previous = metric?.previousValue
  const previousText = isNumeric(previous)
    ? `Período anterior: ${isCurrency ? `${currencySymbol} ${formatNumber(Number(previous))}` : formatCount(Number(previous))}`
    : 'Sin datos del período anterior'
  // Importe exacto (puede llegar como texto con centavos de cifras grandes) para el valor final.
  const exact = known ? String(value) : '0'
  const amount = known ? Number(value) : 0
  const longValue = formatted.length + (isCurrency ? currencySymbol.length + 1 : 0) > 16

  return (
    <section aria-label={label} className={className} data-negative={negative || undefined} data-tone={iconTone}>
      <header className={styles.header}>
        <span aria-hidden='true' className={styles.iconWrap}>
          <Icon color='currentColor' icon={iconName} size={20} style={{ cursor: 'inherit' }} />
        </span>
        <h3 className={styles.label}>{label}</h3>
        {hint && <MetricHint label={label} text={hint} />}
      </header>

      <div className={styles.body}>
        <div className={`${styles.value} ${longValue ? styles.longValue : ''}`}>
          {isCurrency && known
            ? (
              <span className={styles.amount}>
                <CounterAnimation
                  animated
                  animation='reel'
                  decimalSeparator=','
                  direction='decrease'
                  duration={900}
                  formatter={(current: number) => formatCurrency(current === amount ? exact : current)}
                  number={amount}
                  size='1em'
                  stagger={45}
                  tone='neutral'
                />
              </span>
              )
            : <span className={styles.amount}>{formatted}</span>}
        </div>
        {hasSeries
          ? (
            <div className={styles.sparkRow}>
              <Sparkline ariaLabel={`Tendencia de ${label}`} data={sparkline} fill='currentColor' height={48} stroke='currentColor' width={320} />
            </div>
            )
          : featured && <span className={styles.noSeries}>Sin datos de tendencia</span>}
      </div>

      {breakdown.length > 0 && (
        <dl className={styles.breakdown}>
          {breakdown.map(item => {
            const known = isNumeric(item.value)
            const money = item.currency ?? isCurrency
            const amount = !known ? '—' : money ? formatNumber(Math.abs(Number(item.value))) : formatCount(Math.abs(Number(item.value)))
            const sign = known && (item.negative || Number(item.value) < 0) && Number(item.value) !== 0 ? '−' : ''

            return (
              <div className={styles.breakdownItem} key={item.label}>
                <dt>
                  <span className={styles.breakdownLabel}>{item.label}</span>
                  {item.hint && <MetricHint label={item.label} text={item.hint} />}
                </dt>
                <dd>{sign}{known && money ? `${currencySymbol} ` : ''}{amount}</dd>
              </div>
            )
          })}
        </dl>
      )}

      <footer className={styles.footer}>
        {showComparison && (hasChange
          ? (
            <span aria-label={`Variación ${meta.label}: ${changeText} ${comparisonLabel}`} className={`${styles.trend} ${styles[`trend_${trend}`]}`}>
              <Icon color='currentColor' icon={meta.icon} size={15} />
              <span>{changeText}</span>
            </span>
            )
          : <span className={styles.comparison} title={comparisonLabel}>{previousText}</span>)}
        {(subtitle || (hasChange && comparisonLabel)) && <span className={styles.comparison}>{subtitle || comparisonLabel}</span>}
        {href && (
          <Link aria-label={`${actionLabel}: ${label}`} className={styles.cardLink} href={href}>
            <span>{actionLabel}</span>
            <Icon color='currentColor' icon='IconArrowRight' size={14} />
          </Link>
        )}
      </footer>
    </section>
  )
}
