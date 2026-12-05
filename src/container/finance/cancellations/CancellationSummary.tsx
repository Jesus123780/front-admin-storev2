'use client'

import type { RefundCashOption, SaleCancellationView } from 'npm-pkg-hook'
import {
 AmountHighlight, FinancialLedger, type FinancialLedgerRow 
} from 'pkg-components'
import type { RefObject } from 'react'

import { cashName } from '../refunds/RefundCashPicker'
import { minorDecimal } from '../refunds/refundMoney'
import styles from '../refunds/Refunds.module.css'
import { FISCAL_LABELS, PHASE_LABELS } from './cancellationFlow'

/** Efectivo cotizado por el servidor para «todo lo restante» con la caja elegida. */
export interface CancellationQuote { amountMinor: string, cashMinor: string }

export interface CancellationSummaryProps {
  view: SaleCancellationView
  cash: boolean
  quote: CancellationQuote | null
  cashOption: RefundCashOption | null
  /** Lo que queda por reembolsar según el servidor (base de una cancelación externa). */
  remainingMinor: string | null
  detailsOpen: boolean
  onToggleDetails: () => void
  headingRef?: RefObject<HTMLHeadingElement | null>
}

const money = (key: string, label: string, minor: string | null | undefined, extra: Partial<FinancialLedgerRow> = {}): FinancialLedgerRow =>
  ({ key, label, value: minorDecimal(minor), unit: 'MONEY', effect: 'INFO', ...extra })
const text = (key: string, label: string, value: string, extra: Partial<FinancialLedgerRow> = {}): FinancialLedgerRow =>
  ({ key, label, value, unit: 'TEXT', effect: 'INFO', ...extra })
const check = (value: boolean | null, ok: string): string => value === null ? 'No aplica' : value ? ok : 'Pendiente'
const nonZero = (minor: string | null | undefined): boolean => minor !== null && minor !== undefined && minor !== '0'

/**
 * Filas de la venta: el desglose histórico del servidor (`charges`) cuando existe, aunque la venta no sea
 * cancelable. Los conceptos en cero se omiten; un dato desconocido se muestra como tal, nunca como «No registrado».
 */
export function saleRows (view: SaleCancellationView): FinancialLedgerRow[] {
  const c = view.charges ?? null
  const charges: FinancialLedgerRow[] = c === null
    ? [
        money('merchandise', 'Mercancía original', view.originalMerchandiseMinor),
        money('collected', 'Cobro original', view.originalCollectedMinor),
        money('excluded', 'Cargos excluidos', view.excludedChargesMinor, { emphasis: 'muted' })
      ]
    : [
        money('merchandise', 'Mercancía', c.merchandiseMinor),
        // Propina y domicilio se conservan: la cancelación solo devuelve la mercancía.
        ...(nonZero(c.tipMinor) ? [money('tip', 'Propina · no se devuelve', c.tipMinor, { emphasis: 'muted' })] : []),
        ...(nonZero(c.deliveryMinor) ? [money('delivery', 'Domicilio · no se devuelve', c.deliveryMinor, { emphasis: 'muted' })] : []),
        ...(nonZero(c.unexplainedMinor) ? [money('unexplained', 'Diferencia sin explicar', c.unexplainedMinor)] : []),
        ...(c.appliedMinor !== null ? [money('applied', 'Total cobrado', c.appliedMinor, { emphasis: 'strong' })] : []),
        ...(nonZero(c.roundingMinor) ? [money('rounding', 'Redondeo de efectivo', c.roundingMinor, { emphasis: 'muted' })] : []),
        c.settledMinor !== null
          ? money('settled', c.paymentKind === 'CASH' ? 'Efectivo recibido' : 'Recibido', c.settledMinor)
          : text('settled', 'Recibido', c.confirmedCollections === 1 ? 'Desconocido' : `${c.confirmedCollections} cobros confirmados`)
      ]
  return [
    ...charges,
    money('confirmed', 'Devoluciones confirmadas', view.confirmedRefundMinor),
    money('pending', 'Devoluciones pendientes', view.pendingRefundMinor),
    view.verified ? money('net', 'Mercancía neta', view.effectiveMerchandiseMinor, { emphasis: 'strong' }) : text('net', 'Mercancía neta', 'No verificable todavía')
  ]
}

/** Importe que recibe el cliente: siempre del servidor (cotización de caja o restante por reembolsar). */
export function cancellationHero ({ cash, quote, remainingMinor, view }: Pick<CancellationSummaryProps, 'cash' | 'quote' | 'remainingMinor' | 'view'>): string | null {
  if (view.latestCancellationRefund !== null && view.operationPhase !== null && view.operationPhase !== 'WITHDRAWN') {
    return view.latestCancellationRefund.amountMinor
  }
  // Sin devolución posible no hay importe para el cliente (p. ej. en revisión manual).
  if (!view.canRequest) {return null}
  if (cash) {return quote?.cashMinor ?? null}
  return remainingMinor
}

/** Resumen fijo de la cancelación: cifra héroe y, en detalle, la venta, el estado y las verificaciones. */
export function CancellationSummary (props: CancellationSummaryProps) {
  const { view, cash, quote, cashOption, detailsOpen, onToggleDetails, headingRef } = props
  const amount = cancellationHero(props)
  const caption = view.latestCancellationRefund !== null && view.operationPhase !== null
    ? PHASE_LABELS[view.operationPhase] ?? view.operationPhase
    : !view.canRequest
      ? 'La venta no se puede cancelar automáticamente en su estado actual'
      : amount === null
      ? cash ? 'Elige la caja para calcular el efectivo exacto' : 'Lo calcula el servidor'
      : cash ? `En efectivo desde ${cashOption !== null ? cashName(cashOption) : 'la caja elegida'}` : 'Abono por el medio de pago original'
  const sale = saleRows(view)
  const checks: FinancialLedgerRow[] = [
    text('verified', 'Contabilidad de la venta y devoluciones', check(view.verified, 'Cuadra')),
    text('kardex', 'Inventario devuelto (kardex)', check(view.kardexVerified, 'Movimientos completos')),
    text('cashVerified', 'Movimientos de caja de devoluciones', check(view.cashVerified, 'Cuadran')),
    text('provider', 'Abono confirmado por el proveedor', cash ? 'No aplica' : check(view.providerVerified, 'Conciliado')),
    text('fiscal', 'Documento fiscal', FISCAL_LABELS[view.fiscalStatus ?? ''] ?? 'Sin evaluar')
  ]
  return <section className={styles.summary} aria-labelledby='cancellation-summary-heading'>
    <header className={styles.summaryHeader}>
      <p className={styles.summaryEyebrow}>Liquidación de la cancelación</p>
      <h2 id='cancellation-summary-heading' ref={headingRef} tabIndex={-1} className={styles.summaryTitle}>Resumen</h2>
    </header>
    <div className={styles.summaryHero}>
      {/* Sin operación autorizable no se muestra un importe: no es un reembolso garantizado. */}
      {amount === null && !view.canRequest
        ? <p role='status' className={styles.summaryHeroNote}><strong>Sin devolución automática</strong><span>{caption}</span></p>
        : <AmountHighlight label='El cliente recibirá' amount={minorDecimal(amount)} caption={caption} tone='neutral' size='lg' live />}
    </div>
    <button type='button' className={styles.detailsToggle} aria-expanded={detailsOpen} aria-controls='cancellation-summary-details' onClick={onToggleDetails}>
      {detailsOpen ? 'Ocultar detalle' : 'Ver detalle del resumen'}
    </button>
    <div id='cancellation-summary-details' className={styles.summaryDetails} data-open={detailsOpen}>
      <div className={styles.summaryGroup}>
        <h3 className={styles.groupTitle}>Venta</h3>
        <FinancialLedger rows={sale} label='Importes de la venta' />
      </div>
      {cash && view.canRequest && <div className={styles.summaryGroup}>
        <h3 className={styles.groupTitle}>Caja</h3>
        <FinancialLedger rows={[
          text('register', 'Caja', cashOption !== null ? cashName(cashOption) : 'Sin elegir'),
          ...(quote !== null && quote.cashMinor !== quote.amountMinor
            ? [money('base', 'Mercancía', quote.amountMinor, { emphasis: 'muted' }), money('cash', 'Efectivo ajustado', quote.cashMinor)]
            : [])
        ]} label='Caja que entrega' />
      </div>}
      <div className={styles.summaryGroup}>
        <h3 className={styles.groupTitle}>Verificaciones</h3>
        <FinancialLedger rows={checks} label='Verificaciones del servidor' />
      </div>
    </div>
  </section>
}
