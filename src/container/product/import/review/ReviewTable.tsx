'use client'

import type { ProductImportRow, ProductImportRowPatch } from 'npm-pkg-hook'
import {
  formatNumber, Icon, NumberFormat, Section, StatusTag, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import {
 Fragment, useMemo, useState 
} from 'react'

import { EditableCell } from './EditableCell'
import styles from './review.module.css'
import {
  RowDecision, RowDetail, RowPrimaryAction
} from './RowActions'
import {
  type EditableField, isExistingRow, KIND_LABEL, type RowStatus,
rowStatus
} from './rowStatus'

const COLUMNS: TableTitleColumn[] = [
  { id: 'row', key: 'row', name: 'Fila', width: '56px', minWidth: 48, sortable: false, justify: 'flex-end' },
  { id: 'product', key: 'product', name: 'Producto', width: '2.2fr', minWidth: 230, sortable: false },
  { id: 'category', key: 'category', name: 'Categoría', width: '1.1fr', minWidth: 110, sortable: false },
  { id: 'salePrice', key: 'salePrice', name: 'Precio', width: '1fr', minWidth: 100, sortable: false, justify: 'flex-end' },
  { id: 'unitCost', key: 'unitCost', name: 'Costo', width: '1fr', minWidth: 95, sortable: false, justify: 'flex-end' },
  { id: 'quantity', key: 'quantity', name: 'Cantidad', width: '.7fr', minWidth: 80, sortable: false, justify: 'flex-end' },
  { id: 'status', key: 'status', name: 'Estado', width: '1.2fr', minWidth: 140, sortable: false },
  { id: 'actions', key: 'actions', name: 'Acciones', width: '1.8fr', minWidth: 240, sortable: false }
]
const LABEL: Readonly<Record<EditableField, string>> = {
  name: 'Nombre', barcode: 'Código', category: 'Categoría', salePrice: 'Precio', unitCost: 'Costo', quantity: 'Cantidad'
}

interface ReviewTableProps {
  rows: readonly ProductImportRow[]
  loading: boolean
  editable: boolean
  canEdit: boolean
  emptyText: string
  onSave: (patch: ProductImportRowPatch) => Promise<boolean>
}

/** Filas del borrador con Table + Section: una línea por producto y el detalle bajo demanda. */
export const ReviewTable = ({
  rows, loading, editable, canEdit, emptyText, onSave
}: ReviewTableProps) => {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = (id: string) => setOpen(previous => {
    const next = new Set(previous)
    if (next.has(id)) {next.delete(id)} else {next.add(id)}
    return next
  })
  const data = useMemo(() => rows.map(row => ({ id: row.id, row, status: rowStatus(row) })), [rows])
  const disabled = !editable

  const cell = (row: ProductImportRow, status: RowStatus, field: EditableField, kind: 'text' | 'money' | 'integer' = 'text', extra: { className?: string, placeholder?: string } = {}) => {
    const issue = row.issues.find(item => item.field === field && item.level === 'ERROR')
    return (
      <EditableCell
        className={extra.className}
        disabled={disabled}
        field={field}
        hint={issue?.message}
        invalid={Boolean(issue) || (status.validation === 'fix' && status.field === field)}
        kind={kind}
        label={LABEL[field]}
        placeholder={extra.placeholder}
        row={row}
        onSave={onSave}
      />
    )
  }

  return (
    <div aria-busy={loading} className={styles.tableWrap}>
      <Table
        data={data}
        enableColumnFormatting={false}
        enableKeyboardNav={false}
        loading={loading && rows.length === 0}
        reorderBodyChildren={false}
        renderBody={(items: typeof data, titles: TableTitleColumn[]) => items.map(({ id, row, status }, rowIndex) => {
          const expanded = open.has(id)
          const skipped = status.validation === 'skipped'
          const today = !skipped && isExistingRow(row) ? row.matches.find(match => match.productId === row.matchProductId) : undefined
          return (
            <Fragment key={id}>
              <Section className={[styles.row, skipped ? styles.rowSkipped : '', expanded ? styles.rowOpen : ''].filter(Boolean).join(' ')} columnWidth={titles}>
                <TableCell focusable={false} col={0} row={rowIndex}><span className={styles.rowNumber}>{row.rowNumber}</span></TableCell>
                <TableCell focusable={false} col={1} row={rowIndex}>
                  <div className={styles.product}>
                    {cell(row, status, 'name', 'text', { className: styles.nameInput, placeholder: 'Sin nombre' })}
                    <div className={styles.productMeta}>
                      <span className={`${styles.kind} ${styles[`kind_${row.kind}`]}`}>{isExistingRow(row) && row.kind !== 'EXISTING' ? KIND_LABEL.EXISTING : KIND_LABEL[row.kind]}</span>
                      {cell(row, status, 'barcode', 'text', { className: styles.codeInput, placeholder: 'Sin código' })}
                    </div>
                  </div>
                </TableCell>
                <TableCell focusable={false} col={2} row={rowIndex}>{cell(row, status, 'category', 'text', { placeholder: 'Sin categoría' })}</TableCell>
                <TableCell focusable={false} col={3} row={rowIndex}>
                  <div className={styles.compared}>
                    {cell(row, status, 'salePrice', 'money', { placeholder: 'Sin precio' })}
                    {today?.salePrice && row.salePrice !== null && row.salePrice !== today.salePrice && <span className={styles.today}>Hoy <NumberFormat value={today.salePrice} /></span>}
                  </div>
                </TableCell>
                <TableCell focusable={false} col={4} row={rowIndex}>{cell(row, status, 'unitCost', 'money', { placeholder: 'Sin costo' })}</TableCell>
                <TableCell focusable={false} col={5} row={rowIndex}>
                  <div className={styles.compared}>
                    {cell(row, status, 'quantity', 'integer')}
                    {today && row.quantity !== null && row.currentStock !== null && (
                      <span className={styles.today}>Hoy {formatNumber(row.currentStock)}{row.resultingStock !== null && row.resultingStock !== row.currentStock ? ` → ${formatNumber(row.resultingStock)}` : ''}</span>
                    )}
                  </div>
                </TableCell>
                <TableCell focusable={false} col={6} row={rowIndex}>
                  <div className={styles.status}>
                    <StatusTag label={status.label} size='sm' tone={status.tone} />
                    {status.reason && <span className={styles.reason} title={status.reason}>{status.reason}</span>}
                  </div>
                </TableCell>
                <TableCell focusable={false} col={7} row={rowIndex}>
                  <div className={styles.actions}>
                    <RowDecision disabled={disabled} row={row} onSave={onSave} />
                    <RowPrimaryAction disabled={disabled} row={row} status={status} onDetail={() => { if (!expanded) {toggle(id)} }} onSave={onSave} />
                    {canEdit && !skipped && !isExistingRow(row) && (
                      <button aria-label={`Omitir producto, fila ${row.rowNumber}`} className={styles.iconButton} disabled={disabled} title='Omitir producto' type='button'
                        onClick={() => { void onSave({ id: row.id, action: 'SKIP' }) }}>
                        <Icon color='currentColor' icon='IconClose' size={14} />
                      </button>
                    )}
                    <button aria-controls={`import-detail-${id}`} aria-expanded={expanded} aria-label={`${expanded ? 'Ocultar' : 'Ver'} detalle, fila ${row.rowNumber}`}
                      className={`${styles.iconButton} ${expanded ? styles.iconButtonOpen : ''}`} title={expanded ? 'Ocultar detalle' : 'Ver detalle'} type='button' onClick={() => toggle(id)}>
                      <Icon color='currentColor' icon='IconArrowBottom' size={14} />
                    </button>
                  </div>
                </TableCell>
              </Section>
              {expanded && (
                <Section className={styles.detailRow} columnWidth={titles} id={`import-detail-${id}`}>
                  <div className={styles.detailCell} role='gridcell'>
                    <RowDetail disabled={disabled} row={row} onSave={onSave} />
                  </div>
                </Section>
              )}
            </Fragment>
          )
        })}
        titles={COLUMNS}
      />
      {!loading && rows.length === 0 && <div className={styles.empty}><Text color='gray-dark' size='sm'>{emptyText}</Text></div>}
    </div>
  )
}
