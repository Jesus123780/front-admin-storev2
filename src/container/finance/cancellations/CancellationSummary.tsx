'use client'

import type { RefundCashOption, SaleCancellationView } from 'npm-pkg-hook'
import {
 AmountHighlight, FinancialLedger, type FinancialLedgerRow 
} from 'pkg-components'
import type { RefObject } from 'react'

import { glossaryEntry } from '../financialGlossary'
import { cashName } from '../refunds/RefundCashPicker'
import { formatMinor, minorDecimal } from '../refunds/refundMoney'
import styles from '../refunds/Refunds.module.css'
import { hasElectronicPart } from '../refunds/RefundSummary'
import { taxPortionRows } from '../taxPortionRows'
import { FISCAL_LABELS, PHASE_LABELS } from './cancellationFlow'
import local from './CancellationsPage.module.css'

/** Efectivo cotizado por el servidor para «todo lo restante» con la caja elegida. */
export interface CancellationQuote { amountMinor: string, cashMinor: string, electronicMinor?: string }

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
  /** Venta real si esta se corrigió. */
  replacedBy?: string | null
}

const money = (key: string, label: string, minor: string | null | undefined, extra: Partial<FinancialLedgerRow> = {}): FinancialLedgerRow =>
  ({ key, label, value: minorDecimal(minor), unit: 'MONEY', effect: 'INFO', ...extra })
const text = (key: string, label: string, value: string, extra: Partial<FinancialLedgerRow> = {}): FinancialLedgerRow =>
  ({ key, label, value, unit: 'TEXT', effect: 'INFO', ...extra })
/** Rótulo y ayuda del glosario financiero compartido. */
const term = (name: string): Pick<FinancialLedgerRow, 'label' | 'hint'> => {
  const { label, hint } = glossaryEntry(name)
  return { label, hint }
}
/** Rótulo del domicilio cobrado según la modalidad registrada en la venta. */
const deliveryTerm = (c: NonNullable<SaleCancellationView['charges']>): string =>
  nonZero(c.thirdPartyDeliveryMinor) ? 'deliveryThirdKept' : c.deliveryMode ? 'deliveryOwnKept' : 'deliveryKept'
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
        money('merchandise', 'Mercancía', c.merchandiseMinor, { hint: term('merchandiseSold').hint }),
        // Propina y domicilio se conservan: la cancelación solo devuelve la mercancía.
        ...(nonZero(c.tipMinor) ? [money('tip', term('tipKept').label, c.tipMinor, { emphasis: 'muted', hint: term('tipKept').hint })] : []),
        // Domicilio cobrado: de un proveedor (recaudo para terceros) o propio; sin snapshot de modalidad, el rótulo genérico.
        ...(nonZero(c.deliveryMinor) ? [money('delivery', term(deliveryTerm(c)).label, c.deliveryMinor, { emphasis: 'muted', hint: term(deliveryTerm(c)).hint })] : []),
        // Domicilio externo: el cliente lo pagó al proveedor; no está en el cobro, solo se informa.
        ...(nonZero(c.externalDeliveryMinor) ? [money('externalDelivery', term('deliveryExternalPaid').label, c.externalDeliveryMinor, { emphasis: 'muted', hint: term('deliveryExternalPaid').hint })] : []),
        ...(nonZero(c.unexplainedMinor) ? [money('unexplained', 'Diferencia sin explicar', c.unexplainedMinor)] : []),
        ...(c.appliedMinor !== null ? [money('applied', term('chargedTotal').label, c.appliedMinor, { emphasis: 'strong', hint: term('chargedTotal').hint })] : []),
        ...(nonZero(c.roundingMinor) ? [money('rounding', term('cancellationRounding').label, c.roundingMinor, { emphasis: 'muted', hint: term('cancellationRounding').hint })] : []),
        c.settledMinor !== null
          ? money('settled', c.paymentKind === 'CASH' ? term('cashReceived').label : term('received').label, c.settledMinor, { hint: c.paymentKind === 'CASH' ? term('cashReceived').hint : term('received').hint })
          : text('settled', 'Recibido', c.confirmedCollections === 1 ? 'Desconocido' : `${c.confirmedCollections} cobros confirmados`)
      ]
  return [
    ...charges,
    ...taxPortionRows(view.remainingTaxes, 'remaining'),
    money('confirmed', term('refundsConfirmed').label, view.confirmedRefundMinor, { hint: term('refundsConfirmed').hint }),
    money('pending', term('refundsPending').label, view.pendingRefundMinor, { hint: term('refundsPending').hint }),
    ...taxPortionRows(view.confirmedTaxes, 'confirmed'),
    view.verified ? money('net', term('merchandiseNetAfter').label, view.effectiveMerchandiseMinor, { emphasis: 'strong', hint: term('merchandiseNetAfter').hint }) : text('net', 'Mercancía neta', 'No verificable todavía')
  ]
}

/** Importe que recibe el cliente: siempre del servidor (cotización de caja o restante por reembolsar). */
export function cancellationHero ({ cash, quote, remainingMinor, view }: Pick<CancellationSummaryProps, 'cash' | 'quote' | 'remainingMinor' | 'view'>): string | null {
  if (view.latestCancellationRefund !== null && view.operationPhase !== null && view.operationPhase !== 'WITHDRAWN') {
    return view.latestCancellationRefund.amountMinor
  }
  // Sin devolución posible no hay importe para el cliente (p. ej. en revisión manual).
  if (!view.canRequest) {return null}
  if (cash) {return quote === null ? null : (BigInt(quote.cashMinor) + BigInt(quote.electronicMinor ?? '0')).toString()}
  return remainingMinor
}

/** Resumen fijo de la cancelación: cifra héroe y, en detalle, la venta, el estado y las verificaciones. */
export function CancellationSummary (props: CancellationSummaryProps) {
  const { view, cash, quote, cashOption, detailsOpen, onToggleDetails, headingRef, replacedBy = null } = props
  const amount = cancellationHero(props)
  const electronic = hasElectronicPart(quote) || (view.latestCancellationRefund?.legs ?? []).some(leg => leg.paymentKind !== 'CASH')
  const caption = view.latestCancellationRefund !== null && view.operationPhase !== null
    ? PHASE_LABELS[view.operationPhase] ?? view.operationPhase
    : replacedBy !== null
      ? `Venta corregida en ${replacedBy}`
    : !view.canRequest
      ? 'La venta no se puede cancelar automáticamente en su estado actual'
      : amount === null
      ? cash ? 'Elige la caja para calcular el efectivo exacto' : 'Lo calcula el servidor'
      : electronic ? `${formatMinor(quote?.cashMinor ?? '0')} en efectivo y ${formatMinor(quote?.electronicMinor ?? '0')} por el medio electrónico`
      : cash ? `En efectivo desde ${cashOption !== null ? cashName(cashOption) : 'la caja elegida'}` : 'Abono por el medio de pago original'
  const sale = saleRows(view)
  const checks: FinancialLedgerRow[] = [
    text('verified', 'Contabilidad de la venta y devoluciones', check(view.verified, 'Cuadra')),
    text('kardex', 'Inventario devuelto (kardex)', check(view.kardexVerified, 'Movimientos completos')),
    text('cashVerified', 'Movimientos de caja de devoluciones', check(view.cashVerified, 'Cuadran')),
    text('provider', 'Abono confirmado por el proveedor', cash && !electronic ? 'No aplica' : check(view.providerVerified, 'Conciliado')),
    text('fiscal', 'Documento fiscal', FISCAL_LABELS[view.fiscalStatus ?? ''] ?? 'Sin evaluar')
  ]
  return <section className={styles.summary} aria-labelledby='cancellation-summary-heading'>
    <div className={local.summaryTop}>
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
