'use client'

import type {
  RefundAccounting, RefundCashOption, RefundCashQuote, RefundPreview, SalePaymentEvidence, SaleRefundSummary
} from 'npm-pkg-hook'
import {
  AmountHighlight, FinancialLedger, type FinancialLedgerRow
} from 'pkg-components'
import type { RefObject } from 'react'

import { glossaryEntry } from '../financialGlossary'
import { taxPortionRows } from '../taxPortionRows'
import { cashName } from './RefundCashPicker'
import { formatMinor, minorDecimal, parseMinor } from './refundMoney'
import { RefundRoundingHelp } from './RefundRoundingHelp'
import styles from './Refunds.module.css'

/** Importes cotizados por el servidor para la selección revisada. */
export interface RefundQuote { amountMinor: string, cashMinor: string, electronicMinor?: string, roundingMinor: string | null, taxes?: RefundCashQuote['taxes'] }

export interface RefundSummaryProps {
  preview: RefundPreview
  accounting: RefundAccounting | null
  cash: boolean
  quote: RefundQuote | null
  cashOption: RefundCashOption | null
  /** Restante y base original del servidor; null si no está disponible. */
  summary: SaleRefundSummary | null
  /** Pagos de la venta (cobro y devoluciones); null sin permiso o si falló la consulta. */
  evidence: readonly SalePaymentEvidence[] | null
  detailsOpen: boolean
  onToggleDetails: () => void
  headingRef?: RefObject<HTMLHeadingElement | null>
  /** No queda nada por devolver: el resumen muestra lo devuelto, no una devolución nueva. */
  settled?: boolean
  /** Venta real si esta se corrigió: lo revertido es interno; al cliente solo pudo entregársele la diferencia. */
  replacedBy?: string | null
}

const ZERO = BigInt(0)
const REVERTED = { label: 'Revertido por la corrección', hint: 'Movimiento interno: esta versión se revirtió completa y se registró la nueva.' }
const money = (key: string, label: string, minor: string | null | undefined, extra: Partial<FinancialLedgerRow> = {}): FinancialLedgerRow =>
  ({ key, label, value: minorDecimal(minor), unit: 'MONEY', effect: 'INFO', ...extra })
const text = (key: string, label: string, value: string, extra: Partial<FinancialLedgerRow> = {}): FinancialLedgerRow =>
  ({ key, label, value, unit: 'TEXT', effect: 'INFO', ...extra })
/** Rótulo y ayuda del glosario financiero compartido. */
const term = (name: string): Pick<FinancialLedgerRow, 'label' | 'hint'> => {
  const { label, hint } = glossaryEntry(name)
  return { label, hint }
}

/**
 * Importe que recibe el cliente: el efectivo cotizado o el importe del proveedor. Nunca calculado aquí.
 * @param cash - Devolución en efectivo.
 * @param quote - Cotización del servidor.
 * @returns Centavos como texto, o null sin cotización.
 */
export const heroMinor = (cash: boolean, quote: RefundQuote | null): string | null =>
  quote === null ? null : cash ? (BigInt(quote.cashMinor) + BigInt(quote.electronicMinor ?? '0')).toString() : quote.amountMinor

/** Venta mixta: una parte vuelve por un medio electrónico y otra persona la confirma. */
export const hasElectronicPart = (quote: Pick<RefundQuote, 'electronicMinor'> | null): boolean => (quote?.electronicMinor ?? '0') !== '0'

/**
 * Ajuste de redondeo tal como lo cotizó el servidor (`roundingMinor` = efectivo − importe); null si es cero o no es válido.
 * @param quote - Cotización del servidor.
 * @returns Ajuste en centavos.
 */
export function roundingOf (quote: RefundQuote | null): bigint | null {
  const rounding = parseMinor(quote?.roundingMinor)
  return rounding === null || rounding === ZERO ? null : rounding
}

/**
 * Filas de «Esta devolución».
 * @param props - Método y cotización.
 * @returns Filas del ledger.
 */
export function currentRows ({ cash, quote }: Pick<RefundSummaryProps, 'cash' | 'quote'>): FinancialLedgerRow[] {
  const rows: FinancialLedgerRow[] = [quote !== null
    ? money('selected', term('selection').label, quote.amountMinor, { hint: term('selection').hint })
    : text('selected', term('selection').label, cash ? 'Se calcula al revisar' : 'La calcula el servidor al solicitar', { emphasis: 'muted', hint: term('selection').hint })]
  rows.push(...taxPortionRows(quote?.taxes, 'selected'))
  const rounding = roundingOf(quote)
  if (cash && rounding !== null) {
    const abs = rounding < ZERO ? -rounding : rounding
    rows.push(money('rounding', term('cashRounding').label, abs.toString(), { effect: rounding < ZERO ? 'SUBTRACT' : 'ADD', hint: term('cashRounding').hint }))
  }
  if (cash) {
    rows.push(quote !== null
      ? money('cash', term('cashToHand').label, quote.cashMinor, { effect: 'TOTAL', hint: term('cashToHand').hint })
      : text('cash', term('cashToHand').label, '—', { effect: 'TOTAL', hint: term('cashToHand').hint }))
  } else {
    rows.push(text('method', 'Método', 'Tarjeta o transferencia: se devuelve por el mismo medio y se confirma al recibir el abono'))
  }
  return rows
}

/**
 * Filas de «Historial de la venta».
 * @param props - Venta, contabilidad y restante.
 * @returns Filas del ledger.
 */
export function historyRows ({ preview, accounting, summary, replacedBy = null }: Pick<RefundSummaryProps, 'preview' | 'accounting' | 'summary' | 'replacedBy'>): FinancialLedgerRow[] {
  const rows: FinancialLedgerRow[] = [
    money('original', term('merchandiseSold').label, preview.merchandiseNetMinor, { hint: term('merchandiseSold').hint }),
    money('confirmed', replacedBy !== null ? REVERTED.label : term('refunded').label, accounting?.confirmedRefundMinor, { effect: 'SUBTRACT', hint: replacedBy !== null ? REVERTED.hint : term('refunded').hint }),
    money('pending', term('refundPending').label, accounting?.pendingRefundMinor, { emphasis: 'muted', hint: term('refundPending').hint }),
    summary !== null
      ? money('refundable', term('refundable').label, summary.remainingRefundableMinor, { emphasis: 'strong', hint: term('refundable').hint })
      : text('refundable', term('refundable').label, 'No disponible', { emphasis: 'strong', hint: term('refundable').hint })
  ]
  // Impuesto contenido en lo ya devuelto y en lo que aún se puede devolver (tarifa original de la venta).
  rows.push(...taxPortionRows(accounting?.confirmedTaxes, 'confirmed'), ...taxPortionRows(preview.remainingTaxes, 'remaining'))
  // La base original no es lo que queda: solo como referencia cuando difiere.
  if (summary !== null && summary.originalRefundableMinor !== summary.remainingRefundableMinor) {
    rows.push(money('base', term('refundBase').label, summary.originalRefundableMinor, { emphasis: 'muted', hint: term('refundBase').hint }))
  }
  return rows
}

/**
 * Filas de «Caja».
 * @param cashOption - Caja elegida.
 * @returns Filas del ledger.
 */
export function cashRows (cashOption: RefundCashOption | null): FinancialLedgerRow[] {
  const rows: FinancialLedgerRow[] = [text('register', 'Caja', cashOption !== null ? cashName(cashOption) : 'Sin elegir')]
  if (cashOption !== null && cashOption.balanceAfterMinor !== null) {
    rows.push(money('after', 'Saldo después', cashOption.balanceAfterMinor, { emphasis: 'muted' }))
  } else if (cashOption !== null && cashOption.sufficient !== null) {
    rows.push(text('after', 'Saldo', cashOption.sufficient ? 'Suficiente' : 'Insuficiente', { emphasis: 'muted' }))
  }
  return rows
}

/** Resumen: cifra héroe arriba y, debajo, esta devolución, la caja y el historial de la venta. */
export function RefundSummary (props: RefundSummaryProps) {
  const { cash, quote, cashOption, evidence, detailsOpen, onToggleDetails, headingRef, settled = false, replacedBy = null } = props
  const amount = settled ? props.accounting?.confirmedRefundMinor ?? null : heroMinor(cash, quote)
  const rounding = roundingOf(quote)
  const caption = replacedBy !== null ? `La venta real es ${replacedBy}` : settled ? 'Esta venta ya se devolvió por completo' : amount !== null
    ? cash && hasElectronicPart(quote) ? `${formatMinor(quote?.cashMinor ?? '0')} en efectivo y ${formatMinor(quote?.electronicMinor ?? '0')} por el medio electrónico`
    : cash ? `En efectivo desde ${cashOption !== null ? cashName(cashOption) : 'la caja elegida'}` : 'Abono del proveedor externo'
    : cash ? 'Selecciona productos y revisa la devolución' : 'El importe lo calcula el servidor al registrar la solicitud'
  return <section className={styles.summary} aria-labelledby='refund-summary-heading'>
    <header className={styles.summaryHeader}>
      <p className={styles.summaryEyebrow}>Liquidación de la devolución</p>
      <h2 id='refund-summary-heading' ref={headingRef} tabIndex={-1} className={styles.summaryTitle}>Resumen</h2>
    </header>
    <div className={styles.summaryHero}>
      <AmountHighlight label={replacedBy !== null ? REVERTED.label : settled ? 'Devuelto al cliente' : 'El cliente recibirá'} amount={minorDecimal(amount)} caption={caption} tone='neutral' size='lg' live />
    </div>
    <button type='button' className={styles.detailsToggle} aria-expanded={detailsOpen} aria-controls='refund-summary-details' onClick={onToggleDetails}>
      {detailsOpen ? 'Ocultar detalle' : 'Ver detalle del resumen'}
    </button>
    <div id='refund-summary-details' className={styles.summaryDetails} data-open={detailsOpen}>
      {!settled && <div className={styles.summaryGroup}>
        <h3 className={styles.groupTitle}>Esta devolución</h3>
        <FinancialLedger rows={currentRows(props)} label='Esta devolución' />
        {cash && rounding !== null && <RefundRoundingHelp roundingMinor={rounding} evidence={evidence} />}
      </div>}
      {cash && !settled && <div className={styles.summaryGroup}>
        <h3 className={styles.groupTitle}>Caja</h3>
        <FinancialLedger rows={cashRows(cashOption)} label='Caja que entrega' />
      </div>}
      <div className={styles.summaryGroup}>
        <h3 className={styles.groupTitle}>Historial de la venta</h3>
        <FinancialLedger rows={historyRows(props)} label='Historial de la venta' />
      </div>
    </div>
  </section>
}
