'use client'

import { SUPPLIER_DOC_KIND_LABEL, type SupplierInvoice } from 'npm-pkg-hook'
import {
  formatNumber, NumberFormat, Options, ProgressBar, StatusTag, Text
} from 'pkg-components'
import { type CSSProperties, useState } from 'react'

import {
  dueInfo, mediumDate, money, paymentProgress, toMinor
} from '../invoice-format'
import styles from './invoice-detail.module.css'

interface SummaryProps {
  invoice: SupplierInvoice
  today: string
}

export const InvoiceHeader = ({ invoice, today }: SummaryProps) => {
  const due = dueInfo(invoice, today)
  const overdue = due.tone === 'overdue'
  const open = overdue || due.tone === 'soon' || due.tone === 'current'
  const dueLabel = due.label.replace(/ d$/, Math.abs(due.days) === 1 ? ' día' : ' días')
  return (
    <div className={styles.document}>
      <div className={styles.supplier}>
        <Text as='h3' breakWord size='xl' weight='bold'>{invoice.supplierName || 'Proveedor'}</Text>
        <Text color='gray-dark' size='md'>
          {SUPPLIER_DOC_KIND_LABEL[invoice.docKind] ?? invoice.docKind} · Registro #{invoice.number}
        </Text>
      </div>
      <dl className={styles.dates}>
        <div>
          <dt>Emisión</dt>
          <dd>{mediumDate(invoice.issueDate)}</dd>
        </div>
        <div>
          <dt>Vencimiento</dt>
          <dd>
            {mediumDate(invoice.dueDate)}
            {open && (
              <StatusTag
                label={dueLabel}
                size='sm'
                tone={overdue ? 'failed' : due.tone === 'soon' ? 'review' : 'success'}
              />
            )}
          </dd>
        </div>
      </dl>
    </div>
  )
}

export const InvoiceSummary = ({ invoice }: { invoice: SupplierInvoice }) => {
  const [expanded, setExpanded] = useState(false)
  const progress = invoice.status === 'POSTED' ? paymentProgress(invoice) : null
  const credited = (toMinor(invoice.credited) ?? BigInt(0)) > BigInt(0)
  const amountLength = Math.max(...[invoice.total, invoice.paid, invoice.balance].map(value => money(value).length))
  const taxable = invoice.lines.filter(line => (toMinor(line.tax) ?? BigInt(0)) > BigInt(0))
  const taxableBase = taxable.reduce((sum, line) => sum + (toMinor(line.base) ?? BigInt(0)), BigInt(0))
  return (
    <section aria-label='Resumen financiero' className={styles.summary}>
      <dl className={styles.figures} style={{ '--amount-length': amountLength } as CSSProperties}>
        <div>
          <dt>Total de la factura</dt>
          <dd><NumberFormat value={invoice.total} /></dd>
        </div>
        <div>
          <dt>Pagado</dt>
          <dd className={styles.paid}><NumberFormat value={invoice.paid} /></dd>
        </div>
        <div>
          <dt>Saldo pendiente</dt>
          <dd className={styles.balance}><NumberFormat value={invoice.balance} /></dd>
        </div>
      </dl>
      {progress !== null && (
        <div className={styles.progress}>
          <div className={styles.track}>
            <ProgressBar label='Porcentaje pagado del total de la factura' progress={progress} />
          </div>
          <span>{formatNumber(progress)} % pagado</span>
        </div>
      )}
      {credited && (
        <div className={styles.credits}>
          <span>Notas crédito aplicadas</span>
          <NumberFormat sign='deduction' value={invoice.credited} />
        </div>
      )}
      <Options
        active={expanded}
        className={styles.breakdown}
        density='compact'
        handleClick={() => setExpanded(current => !current)}
        label='Desglose contable'
        variant='ghost'
      >
        <dl className={styles.breakdownValues}>
          <div><dt>{taxable.length > 0 && taxable.length === invoice.lines.length ? 'Base gravable' : 'Subtotal sin impuestos'}</dt><dd><NumberFormat value={invoice.subtotal} /></dd></div>
          <div><dt>Impuestos</dt><dd><NumberFormat value={invoice.tax} /></dd></div>
          <div><dt>Impuestos descontables</dt><dd><NumberFormat value={invoice.deductible} /></dd></div>
          <div><dt>Impuestos incorporados al costo</dt><dd><NumberFormat value={invoice.nonRecoverable} /></dd></div>
          {taxable.length > 0 && taxable.length < invoice.lines.length && (
            <div><dt>Base de productos con impuesto</dt><dd><NumberFormat value={taxableBase} /></dd></div>
          )}
        </dl>
      </Options>
    </section>
  )
}
