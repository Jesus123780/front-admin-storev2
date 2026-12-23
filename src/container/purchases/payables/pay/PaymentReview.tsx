'use client'

import type { SupplierInvoice } from 'npm-pkg-hook'
import { Icon, NumberFormat } from 'pkg-components'

import { parseMoney } from '../advance-applications'
import { type AllocationResult, fromMinor } from '../allocation'
import { dueLabel, money } from '../format'
import type { SettlementChoice } from '../settlement'
import { HelpTip } from './HelpTip'
import styles from './pay.module.css'
import type { SupplierChoice } from './SupplierPicker'

interface PaymentReviewProps {
  supplier: SupplierChoice
  methodLabel: string
  methodIcon: string
  /** Caja de donde sale el efectivo; null si el pago es por banco. */
  sessionLabel: string | null
  reference: string
  /** Soporte de la transferencia en un pago con dos medios; null si no aplica. */
  bankReference: string | null
  /** Cómo se resolvió la diferencia de efectivo; null si no hubo. */
  choice: SettlementChoice | null
  /** Valor escrito antes de resolver la diferencia. */
  requestedMinor: bigint | null
  result: AllocationResult
  /** Facturas abiertas del proveedor (las mismas del paso de distribución). */
  invoices: readonly SupplierInvoice[]
}

const ZERO = BigInt(0)
const Money = ({ value }: { value: bigint }) => <NumberFormat hideZeroCents={false} value={value} />

/**
 * Revisión antes de registrar: quién recibe, por dónde sale el dinero y cómo queda cada factura.
 * No calcula nada nuevo: lee el mismo resultado de la distribución que se envía al servidor.
 */
export const PaymentReview = ({ supplier, methodLabel, methodIcon, sessionLabel, reference, bankReference, choice, requestedMinor, result, invoices }: PaymentReviewProps) => {
  const byId = new Map(invoices.map(invoice => [invoice.id, invoice]))
  const openMinor = invoices.reduce((sum, invoice) => sum + (parseMoney(invoice.balance) ?? ZERO), ZERO)
  const remainingMinor = openMinor - result.appliedMinor
  const affected = result.applications.flatMap(application => {
    const invoice = byId.get(application.invoiceId)
    if (!invoice) {return []}
    const balance = parseMoney(invoice.balance) ?? ZERO
    const paid = parseMoney(application.amount) ?? ZERO
    return [{ invoice, paid, after: balance - paid }]
  })
  const differenceMinor = choice && requestedMinor !== null ? choice.cashMinor + choice.bankMinor - requestedMinor : ZERO
  return (
    <section aria-label='Revisión del pago' className={styles.review}>
      <div className={styles.reviewTop}>
        <div className={styles.reviewHero}>
          <span className={styles.reviewLabel}><Icon color='currentColor' icon={methodIcon} size={16} />Vas a pagar</span>
          <strong className={styles.reviewAmount} title={money(result.amountMinor)}><Money value={result.amountMinor ?? ZERO} /></strong>
          <span className={styles.reviewTo}>a <b>{supplier.name}</b> por {methodLabel.toLowerCase()}</span>
        </div>
        <dl className={styles.reviewFacts}>
          <div><dt>Proveedor</dt><dd>{supplier.name}<span>{[supplier.tradeName, supplier.document].filter(Boolean).join(' · ') || 'Sin documento'}</span></dd></div>
          <div><dt>Medio de pago</dt><dd>{methodLabel}{sessionLabel && <span>{sessionLabel}</span>}</dd></div>
          <div><dt>Referencia</dt><dd className={reference.trim() ? '' : styles.reviewEmpty}>{reference.trim() || 'Sin referencia'}{bankReference !== null && <span>Transferencia: {bankReference.trim() || 'sin soporte'}</span>}</dd></div>
          {choice && choice.cashMinor > ZERO && <div><dt>Sale de la caja</dt><dd>{money(choice.cashMinor)}</dd></div>}
          {choice && choice.bankMinor > ZERO && <div><dt>Sale del banco</dt><dd>{money(choice.bankMinor)}</dd></div>}
          {differenceMinor !== ZERO && <div><dt>Diferencia</dt><dd>{money(differenceMinor < ZERO ? -differenceMinor : differenceMinor)} {differenceMinor < ZERO ? 'menos' : 'más'}<span>de lo que escribiste: {money(requestedMinor)}</span></dd></div>}
        </dl>
      </div>

      <dl className={styles.reviewTotals}>
        <div>
          <dt>Aplicado a facturas<HelpTip label='lo aplicado a facturas' text='Parte del pago que baja el saldo de las facturas de la lista.' /></dt>
          <dd><Money value={result.appliedMinor} /></dd>
          <span>{affected.length === 0 ? 'Ninguna factura' : affected.length === 1 ? '1 factura' : `${affected.length} facturas`}</span>
        </div>
        <div className={result.advanceMinor > ZERO ? styles.reviewAdvance : ''}>
          <dt>Anticipo generado<HelpTip label='el anticipo generado' text='Parte del pago que no se asigna a ninguna factura. Queda a tu favor con el proveedor (cuenta 1330) para aplicarla después.' /></dt>
          <dd><Money value={result.advanceMinor} /></dd>
          <span>{result.advanceMinor > ZERO ? 'Queda a tu favor con el proveedor' : 'Todo el pago va a facturas'}</span>
        </div>
        <div>
          <dt>Saldo pendiente resultante<HelpTip label='el saldo pendiente resultante' text='Lo que quedará por pagar en las facturas abiertas de este proveedor después de este pago. No incluye gastos a crédito ni descuenta anticipos.' /></dt>
          <dd><Money value={remainingMinor} /></dd>
          <span>Antes: {money(openMinor)}</span>
        </div>
      </dl>

      {affected.length > 0
        ? (
          <div className={styles.reviewInvoices}>
            <table>
              <caption className={styles.srOnly}>Facturas que recibe el pago</caption>
              <thead>
                <tr><th scope='col'>Factura</th><th scope='col'>Vencimiento</th><th scope='col'>Saldo</th><th scope='col'>Abono</th><th scope='col'>Queda</th></tr>
              </thead>
              <tbody>
                {affected.map(({ invoice, paid, after }) => {
                  const due = dueLabel(invoice.dueDate)
                  return (
                    <tr key={invoice.id}>
                      <td><span className={styles.strong}>#{invoice.number}</span></td>
                      <td><span className={due.late ? styles.late : styles.meta}>{due.text}</span></td>
                      <td>{money(invoice.balance)}</td>
                      <td className={styles.strong}>{money(fromMinor(paid))}</td>
                      <td className={after === ZERO ? styles.settled : ''}>{after === ZERO ? 'Pagada' : money(fromMinor(after))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          )
        : <p className={styles.hint} role='note'>Este pago no se aplica a ninguna factura: todo el valor quedará como anticipo del proveedor.</p>}
    </section>
  )
}
