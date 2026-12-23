'use client'

import type { SupplierPayableBucket, SupplierPayablesSummary } from 'npm-pkg-hook'
import {
  CounterAnimation, FinancialMetricCard, formatNumber, getNumberSeparators, Icon, NumberFormat, Skeleton, Tooltip
} from 'pkg-components'

import { shareOf } from '../allocation'
import {
  AGING_BUCKETS, minorOf, money, percent
} from '../format'
import styles from '../payables.module.css'
import { ErrorState } from './SectionState'

interface PayablesSummaryProps {
  summary: SupplierPayablesSummary | null
  loading: boolean
  /** Fallo de la consulta: sin resumen se muestra el error con reintento, nunca una sección vacía. */
  errorMessage?: string | null
  networkError?: boolean
  onRetry?: () => void
  /** Filtro activo de la tabla, para marcar el indicador o el tramo seleccionado. */
  bucket: SupplierPayableBucket | null
  onBucket: (bucket: SupplierPayableBucket | null) => void
}

const ZERO = BigInt(0)
const plural = (count: number, one: string, many: string) => `${formatNumber(count)} ${count === 1 ? one : many}`
const Money = ({ value }: { value: string }) => <NumberFormat hideZeroCents={false} value={value} />

/**
 * Importe de un indicador con animación de rodillo (mismo patrón que «Ventas del día»). El número solo mueve la
 * animación: el valor final se pinta con el texto exacto del backend, así los centavos de importes grandes no se pierden.
 * Hereda tamaño y color de la tarjeta.
 */
const AnimatedMoney = ({ value }: { value: string }) => {
  const amount = Number(value)
  return (
    <CounterAnimation
      align='start'
      animated
      animation='reel'
      ariaValueText={money(value)}
      className={styles.kpiCounter}
      decimalSeparator={getNumberSeparators().decimal}
      direction='decrease'
      duration={900}
      // Espacio duro tras el símbolo: el rodillo descarta el espacio normal («$12…» en vez de «$ 12…»).
      formatter={(current: number) => money(current === amount ? value : current.toFixed(2)).replace(' ', '\u00a0')}
      number={amount}
      size='1em'
      stagger={45}
      tone='inherit'
    />
  )
}

/**
 * Indicadores y antigüedad de toda la cartera, calculados en el servidor (importes exactos, sin recálculo).
 * Los anticipos se muestran aparte: no se descuentan de la deuda porque se aplican factura por factura.
 * El color semántico aparece solo cuando el valor lo amerita: un vencido en cero no alerta.
 */
export const PayablesSummary = ({ summary, loading, errorMessage = null, networkError = false, onRetry, bucket, onBucket }: PayablesSummaryProps) => {
  if (!summary) {
    if (errorMessage && onRetry) {return <ErrorState message={errorMessage} networkError={networkError} onRetry={onRetry} retrying={loading} />}
    if (!loading) {return null}
    return (
      <div aria-busy='true' aria-label='Cargando resumen de cuentas por pagar' className={styles.overview} role='status'>
        <div className={styles.kpis}>
          <FinancialMetricCard className={styles.kpiHero} emphasis='primary' icon='IconWallet' label='Total por pagar' loading size='lg' value='' />
          <FinancialMetricCard icon='IconCalendarCheck' label='Saldo al día' loading size='lg' value='' />
          <FinancialMetricCard icon='IconCalendarAlert' label='Saldo vencido' loading size='lg' value='' />
          <FinancialMetricCard icon='IconBanknote' label='Anticipos disponibles' loading size='lg' value='' />
          <FinancialMetricCard icon='IconSupplier' label='Proveedores con saldo' loading size='lg' value='' />
        </div>
        <div className={styles.aging}><Skeleton height={14} width='100%' /><Skeleton height={36} width='100%' /></div>
      </div>
    )
  }
  const total = minorOf(summary.total)
  const overdue = minorOf(summary.overdue)
  const current = minorOf(summary.current)
  const advances = minorOf(summary.advances)
  const filter = (target: SupplierPayableBucket, show: string) => ({
    label: bucket === target ? 'Quitar filtro' : show,
    onClick: () => onBucket(bucket === target ? null : target),
    pressed: bucket === target
  })
  return (
    <div className={styles.overview}>
      <section aria-label='Resumen de cuentas por pagar' className={styles.kpis}>
        <FinancialMetricCard
          className={styles.kpiHero}
          description={total > ZERO
            ? `${plural(summary.suppliersWithBalance, 'proveedor con saldo', 'proveedores con saldo')} · facturas y gastos a crédito`
            : 'No tienes saldos pendientes con proveedores'}
          emphasis='primary'
          icon='IconWallet'
          info='Suma de lo que falta por pagar en facturas y gastos a crédito. Los anticipos no se restan: se aplican factura por factura.'
          label='Total por pagar'
          size='lg'
          value={money(summary.total)}
          valueContent={<AnimatedMoney value={summary.total} />}
        />
        <FinancialMetricCard
          action={current > ZERO ? filter('CURRENT', 'Ver al día') : undefined}
          description={total > ZERO ? `${percent(shareOf(current, total))} de la deuda aún no vence` : 'Sin saldos por vencer'}
          icon='IconCalendarCheck'
          info='Parte de la deuda cuya fecha de pago aún no llega.'
          label='Saldo al día'
          size='lg'
          tone={current > ZERO ? 'positive' : 'neutral'}
          value={money(summary.current)}
          valueContent={<AnimatedMoney value={summary.current} />}
        />
        <FinancialMetricCard
          action={overdue > ZERO ? filter('OVERDUE', 'Ver vencidos') : undefined}
          description={overdue > ZERO ? `${percent(shareOf(overdue, total))} de la deuda ya venció` : 'Sin obligaciones vencidas'}
          icon={overdue > ZERO ? 'IconCalendarAlert' : 'IconCalendarClock'}
          info='Parte de la deuda cuya fecha de pago ya pasó.'
          label='Saldo vencido'
          size='lg'
          tone={overdue > ZERO ? 'danger' : 'neutral'}
          value={money(summary.overdue)}
          valueContent={<AnimatedMoney value={summary.overdue} />}
        />
        <FinancialMetricCard
          action={advances > ZERO ? filter('ADVANCES', 'Ver con anticipos') : undefined}
          description={summary.suppliersWithAdvances > 0
            ? `${plural(summary.suppliersWithAdvances, 'proveedor', 'proveedores')} · no descontados de la deuda`
            : 'Sin anticipos por aplicar'}
          icon='IconBanknote'
          info='Dinero ya pagado a proveedores que aún no se ha aplicado a ninguna factura.'
          label='Anticipos disponibles'
          size='lg'
          tone={advances > ZERO ? 'info' : 'neutral'}
          value={money(summary.advances)}
          valueContent={<AnimatedMoney value={summary.advances} />}
        />
        <FinancialMetricCard
          action={summary.unreconciled > 0 ? filter('UNRECONCILED', 'Ver diferencias') : undefined}
          description={summary.unreconciled > 0
            ? `${formatNumber(summary.unreconciled)} con diferencia contable`
            : summary.suppliersWithBalance > 0 ? 'Conciliados con la contabilidad' : 'Ningún proveedor con saldo'}
          icon='IconSupplier'
          info='Proveedores con facturas o gastos a crédito pendientes. La diferencia contable compara los documentos con el libro diario.'
          label='Proveedores con saldo'
          size='lg'
          tone={summary.unreconciled > 0 ? 'warning' : 'neutral'}
          value={formatNumber(summary.suppliersWithBalance)}
        />
      </section>
      <AgingBar active={bucket} onBucket={onBucket} summary={summary} />
    </div>
  )
}

const AgingBar = ({ summary, active, onBucket }: { summary: SupplierPayablesSummary, active: SupplierPayableBucket | null, onBucket: (bucket: SupplierPayableBucket | null) => void }) => {
  const total = minorOf(summary.total)
  const segments = AGING_BUCKETS.map(item => {
    const value = minorOf(summary[item.key])
    return { ...item, value, share: shareOf(value, total), amount: summary[item.key] }
  })
  const present = segments.filter(segment => segment.value > ZERO)
  const selected = segments.some(segment => segment.bucket === active)
  const allCurrent = total > ZERO && minorOf(summary.current) === total
  const toggle = (bucket: SupplierPayableBucket) => onBucket(active === bucket ? null : bucket)
  return (
    <section aria-labelledby='payables-aging-title' className={styles.aging}>
      <div className={styles.agingHead}>
        <span className={styles.agingTitle} id='payables-aging-title'>
          <span aria-hidden='true' className={styles.agingIcon}><Icon color='currentColor' icon='IconChart' size={16} /></span>
          Antigüedad de la deuda
        </span>
        <span className={`${styles.agingCaption} ${allCurrent ? styles.agingCaptionGood : ''}`}>
          {total === ZERO
            ? 'Sin saldos pendientes con proveedores'
            : allCurrent ? 'Toda la deuda está al día' : 'Elige un tramo para filtrar la tabla'}
        </span>
      </div>
      {total > ZERO && (
        <div aria-hidden='true' className={styles.agingBar} data-selected={selected || undefined}>
          {present.map(segment => (
            // La proporción real va en el contenedor (flex-grow = participación), sin anchos mínimos:
            // el botón llena el envoltorio del Tooltip.
            <div className={styles.agingSlot} data-active={active === segment.bucket || undefined} key={segment.key} style={{ flexGrow: segment.share }}>
              <Tooltip portal position='top' text={`${segment.label} · ${money(segment.amount)} · ${percent(segment.share)} del total`}>
                <button className={styles.agingSegment} onClick={() => toggle(segment.bucket)} style={{ background: segment.color }} tabIndex={-1} type='button' />
              </Tooltip>
            </div>
          ))}
        </div>
      )}
      {total > ZERO && (
        <ul className={styles.agingLegend}>
          {segments.map(segment => (
            <li key={segment.key}>
              <button
                aria-label={`${segment.label}: ${money(segment.amount)}, ${percent(segment.share)} de la deuda. ${segment.description}. ${active === segment.bucket ? 'Quitar filtro' : 'Filtrar la tabla'}`}
                aria-pressed={active === segment.bucket}
                className={styles.legendItem}
                disabled={segment.value === ZERO && active !== segment.bucket}
                onClick={() => toggle(segment.bucket)}
                type='button'
              >
                <span className={styles.legendLabel}><span aria-hidden='true' className={styles.legendDot} style={{ background: segment.color }} />{segment.label}</span>
                <span className={styles.legendValue}><Money value={segment.amount} /></span>
                <span className={styles.legendShare}>{percent(segment.share)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
