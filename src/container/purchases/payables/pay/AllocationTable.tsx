'use client'

import type { SupplierInvoice } from 'npm-pkg-hook'
import {
 Checkbox, InputHooks, Section, Table, TableCell, type TableTitleColumn 
} from 'pkg-components'

import { parseMoney } from '../advance-applications'
import {
 type Allocation, type AllocationResult, fromMinor, normalizeAmount 
} from '../allocation'
import { dueLabel, money } from '../format'
import styles from './pay.module.css'

const COLUMNS: TableTitleColumn[] = [
  { id: 'select', key: '', name: '', justify: 'center', width: '44px', minWidth: 44 },
  { id: 'invoice', key: 'number', name: 'Factura', justify: 'flex-start', width: 'minmax(120px, 1.3fr)', minWidth: 120 },
  { id: 'due', key: 'dueDate', name: 'Vencimiento', justify: 'flex-start', width: 'minmax(116px, 1fr)', minWidth: 116 },
  { id: 'balance', key: 'balance', name: 'Saldo', justify: 'flex-end', width: 'minmax(96px, 1fr)', minWidth: 96 },
  { id: 'amount', key: '', name: 'Abono', justify: 'flex-end', width: 'minmax(120px, 1.1fr)', minWidth: 120 },
  { id: 'after', key: '', name: 'Queda debiendo', justify: 'flex-end', width: 'minmax(100px, 1fr)', minWidth: 100 }
]

interface AllocationTableProps {
  invoices: SupplierInvoice[]
  allocation: Allocation
  result: AllocationResult
  disabled: boolean
  onToggle: (invoice: SupplierInvoice, checked: boolean) => void
  onChange: (invoiceId: string, value: string) => void
}

/** Facturas abiertas del proveedor con abono editable por fila; el saldo resultante se calcula en centavos exactos. */
export const AllocationTable = ({ invoices, allocation, result, disabled, onToggle, onChange }: AllocationTableProps) => (
  <div className={styles.tableCard}>
    <Table
      data={invoices}
      enableKeyboardNav
      pointer={false}
      renderBody={(rows: SupplierInvoice[], titles: TableTitleColumn[], first: number) => rows.map((invoice, index) => {
        const rowIndex = first + index
        const raw = allocation[invoice.id] ?? ''
        const value = raw ? parseMoney(normalizeAmount(raw)) : null
        const balance = parseMoney(invoice.balance) ?? BigInt(0)
        const error = result.rowErrors[invoice.id]
        const after = value !== null && !error ? balance - value : balance
        const checked = value !== null && value > BigInt(0)
        const due = dueLabel(invoice.dueDate)
        const document = [invoice.docPrefix, invoice.docNumber].filter(Boolean).join('-')
        return (
          <Section className={checked ? styles.rowSelected : ''} columnWidth={titles} key={invoice.id} padding='6px 0px'>
            <TableCell col={0} row={rowIndex}>
              <Checkbox
                checked={checked}
                disabled={disabled}
                id={`alloc-${invoice.id}`}
                label={<span className={styles.srOnly}>Abonar a la factura {invoice.number}</span>}
                name={`alloc-${invoice.id}`}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) => onToggle(invoice, event.target.checked)}
              />
            </TableCell>
            <TableCell col={1} row={rowIndex}>
              <span className={styles.stack}>
                <span className={styles.strong}>#{invoice.number}</span>
                <span className={styles.meta}>{document || 'Sin documento'}</span>
              </span>
            </TableCell>
            <TableCell col={2} row={rowIndex}>
              <span className={styles.stack}>
                <span className={styles.tabular}>{invoice.dueDate}</span>
                <span className={due.late ? styles.late : styles.meta}>{due.text}</span>
              </span>
            </TableCell>
            <TableCell col={3} row={rowIndex}><span className={styles.amount}>{money(invoice.balance)}</span></TableCell>
            <TableCell col={4} row={rowIndex}>
              <div className={styles.amountInput}>
                <InputHooks
                  aria-label={`Abono a la factura ${invoice.number}`}
                  disabled={disabled}
                  errorMessage={error ?? ''}
                  inputMode='decimal'
                  name={`payment-${invoice.id}`}
                  onChange={event => onChange(invoice.id, normalizeAmount(event.target.value))}
                  placeholder='0'
                  value={raw}
                />
              </div>
            </TableCell>
            <TableCell col={5} row={rowIndex}>
              <span className={`${styles.amount} ${after === BigInt(0) ? styles.settled : ''}`}>{after === BigInt(0) ? 'Pagada' : money(fromMinor(after))}</span>
            </TableCell>
          </Section>
        )
      })}
      titles={COLUMNS}
    />
  </div>
)
