'use client'

import type { SupplierInvoice } from 'npm-pkg-hook'
import {
  AmountInput, Checkbox, getCurrencySymbol, Icon, NumberFormat, Section, Table, TableCell, type TableTitleColumn
} from 'pkg-components'
import {
  type ChangeEvent, type ReactNode, useEffect, useRef, useState
} from 'react'

import { DUE_SOON_DAYS, mediumDate } from '../../invoices/invoice-format'
import { parseMoney } from '../advance-applications'
import {
  type Allocation, type AllocationResult, normalizeAmount
} from '../allocation'
import {
  daysLate, dueLabel, money
} from '../format'
import styles from './pay.module.css'

// Proporciones según el contenido: el abono (editable) y los importes mandan. Sin `key`: la lista ya llega por
// vencimiento y los controles de orden le quitaban ancho a los importes (de ahí el scroll horizontal).
const COLUMNS: TableTitleColumn[] = [
  { id: 'select', key: '', name: '', justify: 'center', width: '44px', minWidth: 44, resizable: false },
  { id: 'invoice', key: '', name: 'Factura', justify: 'flex-start', width: '1fr', minWidth: 96 },
  { id: 'due', key: '', name: 'Vencimiento', justify: 'flex-start', width: '1.05fr', minWidth: 104 },
  { id: 'balance', key: '', name: 'Saldo', justify: 'flex-end', width: '1.35fr', minWidth: 112 },
  { id: 'amount', key: '', name: 'Abono', justify: 'flex-end', width: '1.45fr', minWidth: 136 },
  { id: 'after', key: '', name: 'Saldo restante', justify: 'flex-end', width: '1.35fr', minWidth: 120 }
]

/** Por debajo de este ancho la tabla no cabe sin scroll: cada factura pasa a una composición vertical. */
const COMPACT_BELOW = 600
const ZERO = BigInt(0)

interface AllocationTableProps {
  invoices: SupplierInvoice[]
  allocation: Allocation
  result: AllocationResult
  disabled: boolean
  onToggle: (invoice: SupplierInvoice, checked: boolean) => void
  onChange: (invoiceId: string, value: string) => void
}

type RowState = 'idle' | 'partial' | 'covered' | 'invalid'
type DueTone = 'late' | 'today' | 'soon' | 'current'

const dueTone = (dueDate: string): DueTone => {
  const late = daysLate(dueDate)
  if (late > 0) {return 'late'}
  if (late === 0) {return 'today'}
  return -late <= DUE_SOON_DAYS ? 'soon' : 'current'
}

const cents = (value: string): bigint | null => {
  const text = normalizeAmount(value)
  return text ? parseMoney(text) : null
}

/** Ancho real del contenedor (el modal), no de la ventana. Sin `ResizeObserver` se asume el diseño de tabla. */
const useCompact = (below: number) => {
  const ref = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof ResizeObserver === 'undefined') {return undefined}
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width > 0 && entry.contentRect.width < below))
    observer.observe(node)
    return () => observer.disconnect()
  }, [below])
  return { ref, compact }
}

const REMAINING: Record<RowState, string> = {
  idle: 'Sin abono',
  partial: 'Abono parcial',
  covered: 'Cubierta con este pago',
  invalid: 'Revisa el abono'
}

/**
 * Facturas abiertas del proveedor con abono editable por fila. El saldo restante es una proyección de esta
 * distribución (centavos exactos): la factura solo queda pagada cuando el servidor registra el pago.
 */
export const AllocationTable = ({ invoices, allocation, result, disabled, onToggle, onChange }: AllocationTableProps) => {
  const { ref, compact } = useCompact(COMPACT_BELOW)

  const rowOf = (invoice: SupplierInvoice) => {
    const raw = allocation[invoice.id] ?? ''
    const value = raw ? cents(raw) : null
    const balance = parseMoney(invoice.balance) ?? ZERO
    const over = value !== null && value > balance
    // El importe va con el formato del comercio; el resto de mensajes vienen de la validación compartida.
    const error = over ? `El saldo máximo de esta factura es ${money(invoice.balance)}` : result.rowErrors[invoice.id]
    const checked = value !== null && value > ZERO
    const after = checked && !error ? balance - (value ?? ZERO) : balance
    const state: RowState = error ? 'invalid' : !checked ? 'idle' : after === ZERO ? 'covered' : 'partial'
    const document = [invoice.docPrefix, invoice.docNumber].filter(Boolean).join('-')
    const errorId = `payment-${invoice.id}-error`

    const select = (
      <Checkbox
        checked={checked}
        disabled={disabled}
        id={`alloc-${invoice.id}`}
        label={<span className={styles.srOnly}>Abonar a la factura {invoice.number}</span>}
        name={`alloc-${invoice.id}`}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onToggle(invoice, event.target.checked)}
      />
    )
    // Primero el documento que el proveedor y el comerciante reconocen; el consecutivo interno, después.
    const identity = (
      <span className={styles.invoiceId}>
        <span aria-hidden='true' className={styles.invoiceIcon}><Icon color='currentColor' icon='IconInvoice' size={16} /></span>
        <span className={styles.stack}>
          <span className={styles.strong}>{document || `Factura #${invoice.number}`}</span>
          <span className={styles.meta}>{document ? `Factura #${invoice.number}` : 'Sin número del proveedor'}</span>
        </span>
      </span>
    )
    const due = (
      <span className={styles.stack}>
        <span className={styles.dueDate}>{mediumDate(invoice.dueDate)}</span>
        <span className={styles.dueStatus} data-tone={dueTone(invoice.dueDate)}>{dueLabel(invoice.dueDate).text}</span>
      </span>
    )
    const balanceNode = <span className={styles.amount}><NumberFormat hideZeroCents={false} value={invoice.balance} /></span>
    const field = (
      <span className={styles.amountField}>
        <AmountInput
          allowDecimals
          allowNegativeValue={false}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          aria-label={`Abono a la factura ${invoice.number}`}
          decimalScale={2}
          decimalsLimit={2}
          density='compact'
          disabled={disabled}
          name={`payment-${invoice.id}`}
          onValueChange={(next: string | number | null | undefined, _name?: string, values?: { value?: string }) => {
            // Texto exacto que escribió el usuario (no el número): sin pérdida de centavos.
            const text = typeof values?.value === 'string' ? values.value : next === undefined || next === null ? '' : String(next)
            // Al salir del campo el control vuelve a avisar con el mismo importe: no cuenta como edición manual.
            if (cents(text) === cents(raw) && Boolean(text) === Boolean(raw)) {return}
            onChange(invoice.id, normalizeAmount(text))
          }}
          placeholder='0'
          prefix={getCurrencySymbol()}
          value={raw}
        />
        {error && <span className={styles.fieldError} id={errorId} role='alert'>{error}</span>}
      </span>
    )
    const remaining = (
      <span className={styles.remaining} data-state={state}>
        <span className={styles.amount}><NumberFormat hideZeroCents={false} value={after} /></span>
        <span className={styles.remainingStatus}>{REMAINING[state]}</span>
      </span>
    )
    return { state, select, identity, due, balanceNode, field, remaining }
  }

  const cell = (label: string, node: ReactNode) => (
    <div className={styles.cardCell}><span className={styles.cardLabel}>{label}</span>{node}</div>
  )

  return (
    <div className={styles.tableCard} ref={ref}>
      {compact
        ? (
          <ul aria-label='Facturas pendientes' className={styles.cards}>
            {invoices.map(invoice => {
              const row = rowOf(invoice)
              return (
                <li className={styles.card} data-state={row.state} key={invoice.id}>
                  <div className={styles.cardHead}>{row.select}{row.identity}<span className={styles.cardDue}>{row.due}</span></div>
                  <div className={styles.cardBody}>
                    {cell('Saldo', row.balanceNode)}
                    {cell('Saldo restante', row.remaining)}
                    <div className={styles.cardField}><span className={styles.cardLabel}>Abono</span>{row.field}</div>
                  </div>
                </li>
              )
            })}
          </ul>
          )
        : (
          <Table
            data={invoices}
            enableColumnDrag={false}
            enableColumnFormatting={false}
            enableColumnResize={false}
            enableKeyboardNav
            pointer={false}
            renderBody={(rows: SupplierInvoice[], titles: TableTitleColumn[], first: number) => rows.map((invoice, index) => {
              const rowIndex = first + index
              const row = rowOf(invoice)
              return (
                <Section className={`${styles.allocRow} ${styles[`row_${row.state}`] ?? ''}`} columnWidth={titles} key={invoice.id} padding='0px'>
                  <TableCell className={styles.allocCell} col={0} row={rowIndex}>{row.select}</TableCell>
                  <TableCell className={styles.allocCell} col={1} row={rowIndex}>{row.identity}</TableCell>
                  <TableCell className={styles.allocCell} col={2} row={rowIndex}>{row.due}</TableCell>
                  <TableCell className={styles.allocCell} col={3} row={rowIndex}>{row.balanceNode}</TableCell>
                  <TableCell className={styles.allocCell} col={4} row={rowIndex}>{row.field}</TableCell>
                  <TableCell className={styles.allocCell} col={5} row={rowIndex}>{row.remaining}</TableCell>
                </Section>
              )
            })}
            titles={COLUMNS}
          />
          )}
    </div>
  )
}
