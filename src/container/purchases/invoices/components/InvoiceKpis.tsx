'use client'

import type { SupplierInvoiceSummary } from 'npm-pkg-hook'
import {
  CounterAnimation, FinancialMetricCard, FinancialMetricGroup, FinancialMetricStack, formatNumber, SegmentedProgress
} from 'pkg-components'

import { moneyCounter } from '../../../finance/accounting/format'
import {
 DUE_SOON_DAYS, mediumDate, money 
} from '../invoice-format'
import {
  balanceComposition, type DateRange, isPositive, type PeriodComparison
} from '../invoice-kpis'
import styles from '../invoices.module.css'
import type { InvoiceView } from './InvoicesToolbar'

/**
 * Importe animado al cambiar (filtro de fechas, pago o factura nueva). Hereda tamaño y color de la tarjeta,
 * así conserva la jerarquía y el tono semántico; `value` de la tarjeta sigue siendo el texto de referencia.
 * @param amount Importe exacto del servidor.
 * @param negative Se muestra restando (notas crédito).
 * @returns Contador para `valueContent`.
 */
const animatedMoney = (amount: string | null | undefined, negative = false) => {
  const counter = moneyCounter(amount ?? null)
  return (
    <CounterAnimation
      {...counter}
      align='start'
      ariaValueText={negative ? `− ${counter.ariaValueText}` : counter.ariaValueText}
      prefix={negative ? '− ' : undefined}
      size='1em'
      tone='inherit'
    />
  )
}

interface InvoiceKpisProps {
  /** Movimientos del periodo de la tendencia (exactos del servidor). */
  period: {
    total: string
    purchases: string
    credits: string
    loading: boolean
    available: boolean
    range: DateRange
    /** La tendencia está filtrada por un proveedor: el periodo también. */
    supplierFiltered: boolean
    comparison: PeriodComparison | null
  }
  /** Saldos acumulados a hoy (exactos del servidor). */
  summary: SupplierInvoiceSummary | null
  summaryLoading: boolean
  summaryError: string | null
  /** Filtro activo de la tabla: la tarjeta correspondiente se marca como seleccionada. */
  view: InvoiceView
  /** Aplica (o quita) un filtro de la tabla desde un indicador. */
  onView: (view: InvoiceView) => void
  /** Lleva a la tendencia de compras. Null si no hay permiso. */
  onShowTrend: (() => void) | null
}

const plural = (count: number, one: string, many: string) => `${formatNumber(count)} ${count === 1 ? one : many}`

// Reglas reales del backend: PurchaseReports.trend y SequelizeSupplierInvoiceRepository.summary.
const INFO = {
  net: 'Facturas registradas menos notas crédito, por fecha contable dentro del periodo. Montos con IVA. No cuenta facturas anuladas.',
  purchases: 'Total con IVA de las facturas registradas cuya fecha contable cae en el periodo. Las anuladas no cuentan.',
  credits: 'Total de las notas crédito de proveedores con fecha contable en el periodo. Restan de las compras netas.',
  open: 'Suma de saldos de facturas registradas: total − pagos − notas crédito. Es un saldo a hoy, no cambia con el periodo. No incluye gastos a crédito ni anticipos (ver Cuentas por pagar).',
  overdue: 'Parte del total por pagar de facturas con vencimiento anterior a hoy. Ya está dentro del total: no se suma otra vez.',
  dueSoon: (days: number) => `Parte del total por pagar de facturas que vencen hoy o en los próximos ${days} días. Ya está dentro del total: no se suma otra vez.`
}

const netDescription = (period: InvoiceKpisProps['period']): string => {
  const total = period.total.trim()
  if (total.startsWith('-')) {return 'Las notas crédito superan las facturas del periodo'}
  if (!isPositive(total)) {
    return isPositive(period.purchases) || isPositive(period.credits) ? 'Las notas crédito compensan las facturas del periodo' : 'Sin facturas ni notas crédito en el periodo'
  }
  return 'Lo comprado en el periodo, ya descontadas las notas crédito'
}

/**
 * Resumen financiero en dos grupos que no se mezclan: movimientos del periodo seleccionado y saldos abiertos a hoy.
 * Ninguna cifra se recalcula en el cliente: los importes son los del servidor; solo la barra de composición
 * y la comparación derivan proporciones de esos importes exactos.
 * @param props
 * @returns Indicadores.
 */
export const InvoiceKpis = ({ period, summary, summaryLoading, summaryError, view, onView, onShowTrend }: InvoiceKpisProps) => {
  const balanceLoading = summaryLoading && !summary
  const overdueCount = summary?.overdueCount ?? 0
  const dueSoonCount = summary?.dueSoonCount ?? 0
  const openCount = summary?.openCount ?? 0
  const days = summary?.dueSoonDays ?? DUE_SOON_DAYS
  const composition = summary ? balanceComposition(summary.openBalance, summary.overdueBalance, summary.dueSoonBalance) : null
  const hasCredits = isPositive(period.credits)

  /** Acceso que activa un filtro de la tabla; con el filtro activo, lo quita. */
  const filter = (target: InvoiceView, label: string, enabled: boolean) => {
    const pressed = view === target
    if (!enabled && !pressed) {return undefined}
    return { label: pressed ? 'Quitar filtro' : label, onClick: () => onView(pressed ? 'ALL' : target), pressed }
  }

  return (
    <section aria-label='Resumen financiero' className={styles.kpis}>
      {period.available && (
        <FinancialMetricGroup
          kind='period'
          scope={`${mediumDate(period.range.from)} – ${mediumDate(period.range.to)}${period.supplierFiltered ? ' · un proveedor' : ''} · cambia con el filtro de fechas`}
          scopeIcon='IconCalendar'
          title='Movimientos del periodo'
        >
          <FinancialMetricCard
            action={onShowTrend ? { label: 'Ver tendencia', onClick: onShowTrend } : undefined}
            description={netDescription(period)}
            emphasis='primary'
            icon='IconBuys'
            info={INFO.net}
            label='Compras netas'
            loading={period.loading}
            trend={period.comparison ?? undefined}
            value={money(period.total)}
            valueContent={animatedMoney(period.total)}
          />
          <FinancialMetricStack ariaLabel='Composición de las compras netas'>
            <FinancialMetricCard
              action={isPositive(period.purchases) ? { label: 'Ver facturas', onClick: () => onView('ALL') } : undefined}
              description='Con IVA, sin anuladas'
              emphasis='compact'
              icon='IconInvoice'
              info={INFO.purchases}
              label='Facturas registradas'
              loading={period.loading}
              value={money(period.purchases)}
              valueContent={animatedMoney(period.purchases)}
            />
            <FinancialMetricCard
              action={hasCredits && onShowTrend ? { label: 'Ver en la tendencia', onClick: onShowTrend } : undefined}
              description={hasCredits ? 'Restan de las compras' : 'Sin notas crédito en el periodo'}
              emphasis='compact'
              icon='IconCreditNote'
              info={INFO.credits}
              label='Notas crédito'
              loading={period.loading}
              value={hasCredits ? `− ${money(period.credits)}` : money(period.credits)}
              valueContent={animatedMoney(period.credits, hasCredits)}
              valueTitle={money(period.credits)}
            />
          </FinancialMetricStack>
        </FinancialMetricGroup>
      )}

      <FinancialMetricGroup
        kind='balance'
        scope={`Corte: ${summary ? mediumDate(summary.asOf) : 'hoy'} · no depende del periodo`}
        scopeIcon='IconWallet'
        title='Saldos a hoy'
      >
        {summaryError
          ? <p className={styles.kpiError} role='alert'>No se pudieron cargar los saldos: {summaryError}</p>
          : (
            <>
              <FinancialMetricCard
                action={filter('OPEN', 'Ver facturas por pagar', openCount > 0)}
                description={openCount ? plural(openCount, 'factura con saldo', 'facturas con saldo') : 'Sin saldos pendientes'}
                emphasis='primary'
                icon='IconWallet'
                info={INFO.open}
                label='Total por pagar'
                loading={balanceLoading || !summary}
                value={money(summary?.openBalance)}
                valueContent={animatedMoney(summary?.openBalance)}
              >
                {composition && (overdueCount > 0 || dueSoonCount > 0) && (
                  <SegmentedProgress
                    hideLegend
                    label='Composición del total por pagar'
                    segments={[
                      { id: 'overdue', label: 'Vencido', value: composition.overdue, tone: 'failed', display: money(summary?.overdueBalance) },
                      { id: 'due-soon', label: `Vence en ${days} días`, value: composition.dueSoon, tone: 'review', display: money(summary?.dueSoonBalance) },
                      { id: 'rest', label: 'Resto', value: composition.rest, tone: 'expired', display: 'vence después o sin fecha' }
                    ]}
                  />
                )}
              </FinancialMetricCard>
              <FinancialMetricStack ariaLabel='Incluido en el total por pagar'>
                <FinancialMetricCard
                  action={filter('OVERDUE', `Ver ${plural(overdueCount, 'vencida', 'vencidas')}`, overdueCount > 0)}
                  description={overdueCount > 0 ? `${plural(overdueCount, 'factura', 'facturas')} · dentro del total` : 'Nada vencido'}
                  emphasis='compact'
                  icon='IconCalendarAlert'
                  info={INFO.overdue}
                  label='Vencido'
                  loading={balanceLoading || !summary}
                  tone={overdueCount > 0 ? 'danger' : 'neutral'}
                  value={money(summary?.overdueBalance)}
                  valueContent={animatedMoney(summary?.overdueBalance)}
                />
                <FinancialMetricCard
                  action={filter('DUE_SOON', `Ver ${plural(dueSoonCount, 'factura', 'facturas')}`, dueSoonCount > 0)}
                  description={dueSoonCount > 0 ? `${plural(dueSoonCount, 'factura', 'facturas')} · dentro del total` : 'Sin vencimientos cercanos'}
                  emphasis='compact'
                  icon='IconCalendarClock'
                  info={INFO.dueSoon(days)}
                  label={`Vence en ${days} días`}
                  loading={balanceLoading || !summary}
                  tone={dueSoonCount > 0 ? 'warning' : 'neutral'}
                  value={money(summary?.dueSoonBalance)}
                  valueContent={animatedMoney(summary?.dueSoonBalance)}
                />
              </FinancialMetricStack>
            </>
          )}
      </FinancialMetricGroup>
    </section>
  )
}
