'use client'

import {
 SUPPLIER_DOC_KIND_LABEL, type SupplierInvoice, type SupplierInvoiceSortKey 
} from 'npm-pkg-hook'
import {
  Button, Icon, Pagination, Section, StatusTag, Table, TableCell, type TableSortChange, type TableTitleColumn, Text
} from 'pkg-components'
import Link from 'next/link'
import { useMemo } from 'react'

import { payInvoiceHref } from '../../payables/usePayInvoiceLink'
import {
  documentLabel, dueInfo, invoiceStatus, money, shortDate, toMinor
} from '../invoice-format'
import styles from '../invoices.module.css'

/** Etiqueta corta del tipo de documento para la tabla (la completa queda en el título). */
const DOC_KIND_SHORT: Record<string, string> = {
  ELECTRONIC_INVOICE: 'Factura electrónica',
  SUPPORT_DOCUMENT: 'Documento soporte',
  EQUIVALENT_DOCUMENT: 'Doc. equivalente',
  POS_TICKET: 'Tiquete POS'
}

const SORTABLE: Record<string, SupplierInvoiceSortKey> = { number: 'number', issueDate: 'issueDate', dueDate: 'dueDate', total: 'total', balance: 'balance' }

const COLUMNS: TableTitleColumn[] = [
  { id: 'number', key: 'number', name: 'Factura', width: '1fr', minWidth: 130, sortable: true, dataType: 'number' },
  { id: 'supplier', key: 'supplier', name: 'Proveedor', width: '1.6fr', minWidth: 142 },
  { id: 'kind', key: 'kind', name: 'Tipo', width: '1fr', minWidth: 104 },
  { id: 'issueDate', key: 'issueDate', name: 'Emisión', width: '.75fr', minWidth: 96, sortable: true, dataType: 'date' },
  { id: 'dueDate', key: 'dueDate', name: 'Vencimiento', width: '1fr', minWidth: 130, sortable: true, dataType: 'date' },
  { id: 'total', key: 'total', name: 'Total', width: '.9fr', minWidth: 110, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'balance', key: 'balance', name: 'Saldo', width: '.9fr', minWidth: 110, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'status', key: 'status', name: 'Estado', width: '.9fr', minWidth: 120 },
  { id: 'actions', key: 'actions', name: 'Acciones', width: '.8fr', minWidth: 124, justify: 'center' }
]

/** Con saldo y vigente. El servidor además exige que el proveedor esté activo y lo valida al registrar el pago. */
const isPayable = (invoice: SupplierInvoice): boolean => invoice.status === 'POSTED' && (toMinor(invoice.balance) ?? BigInt(0)) > BigInt(0)

interface InvoicesTableProps {
  items: readonly SupplierInvoice[]
  loading: boolean
  refreshing: boolean
  errorMessage: string | null
  onRetry: () => void
  today: string
  page: number
  pageSize: number
  total: number
  onPage: (page: number) => void
  onSort: (sortBy: SupplierInvoiceSortKey | null, sortDir: 'ASC' | 'DESC') => void
  onOpen: (invoice: SupplierInvoice) => void
  filtered: boolean
  onClearFilters: () => void
  canRegister: boolean
  /** Puede pagar a proveedores: las facturas con saldo muestran «Pagar». */
  canPay: boolean
  onRegister: () => void
}

/**
 * Tabla de facturas con orden y paginación en el servidor (Table + Section de pkg-components).
 * @param props
 * @returns Tabla con sus estados de carga, error y vacío.
 */
export const InvoicesTable = ({
  items, loading, refreshing, errorMessage, onRetry, today, page, pageSize, total, onPage, onSort, onOpen, filtered, onClearFilters, canRegister, canPay, onRegister
}: InvoicesTableProps) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const pagination = useMemo(() => ({ currentPage: Math.min(page, totalPages), totalPages, pageSize, mode: 'server' as const }), [page, pageSize, totalPages])
  const pages = useMemo(() => Array.from({ length: totalPages }, (_, index) => index + 1), [totalPages])
  const rows = useMemo(() => items.map(invoice => ({ ...invoice, supplier: invoice.supplierName ?? '', kind: invoice.docKind, invoice })), [items])
  const firstLoad = loading && items.length === 0 && !errorMessage

  const handleSort = (sort: TableSortChange[]) => {
    const current = sort[0]
    const key = current ? SORTABLE[current.key] ?? null : null
    onSort(key, current?.direction === 0 ? 'ASC' : 'DESC')
  }

  return (
    <section aria-busy={loading} aria-label='Facturas de proveedor' className={styles.tableCard}>
      {errorMessage && (
        <div className={styles.inlineError} role='alert'>
          <Text color='error' size='sm'>No se pudieron cargar las facturas: {errorMessage}</Text>
          <Button onClick={onRetry} type='button'>Reintentar</Button>
        </div>
      )}
      <div className={`${styles.tableWrap} ${refreshing ? styles.tableRefreshing : ''}`}>
        <Table
          columnStorageKey='venty.purchases.invoices.table.v2'
          data={rows}
          enableColumnFormatting={false}
          enableColumnResize
          enableKeyboardNav
          loading={firstLoad}
          onSortChange={handleSort}
          pagination={pagination}
          renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => {
            const due = dueInfo(row.invoice, today)
            const status = invoiceStatus(row.invoice, today)
            const document = documentLabel(row.docPrefix, row.docNumber)
            return (
              <Section columnWidth={titles} key={row.id}>
                <TableCell col={0} row={rowIndex}>
                  <span className={styles.cellStack}>
                    <button aria-label={`Abrir factura ${row.number} (${document})`} className={styles.link} onClick={() => onOpen(row.invoice)} type='button'>{document}</button>
                    <span className={styles.cellMeta}>#{row.number}</span>
                  </span>
                </TableCell>
                <TableCell col={1} row={rowIndex}><span className={styles.ellipsis} title={row.supplier}>{row.supplier || '—'}</span></TableCell>
                <TableCell col={2} row={rowIndex}><span className={styles.ellipsis} title={SUPPLIER_DOC_KIND_LABEL[row.docKind] ?? row.docKind}>{DOC_KIND_SHORT[row.docKind] ?? row.docKind}</span></TableCell>
                <TableCell col={3} row={rowIndex}><span className={styles.num}>{shortDate(row.issueDate)}</span></TableCell>
                <TableCell col={4} row={rowIndex}>
                  <span className={styles.cellStack}>
                    <span className={styles.num}>{shortDate(row.dueDate)}</span>
                    {(due.tone === 'overdue' || due.tone === 'soon') && <span className={`${styles.due} ${styles[`due_${due.tone}`]}`}>{due.label}</span>}
                  </span>
                </TableCell>
                <TableCell col={5} row={rowIndex}><span className={styles.amount}>{money(row.total)}</span></TableCell>
                <TableCell col={6} row={rowIndex}><span className={`${styles.amount} ${row.balance === '0.00' ? styles.amountMuted : ''}`}>{money(row.balance)}</span></TableCell>
                <TableCell col={7} row={rowIndex}><StatusTag label={status.label} size='sm' tone={status.tone} /></TableCell>
                <TableCell col={8} row={rowIndex}>
                  <span className={styles.rowActions}>
                  {canPay && isPayable(row.invoice) && <Link aria-label={`Pagar la factura ${document}, saldo ${money(row.balance)}`} className={styles.payLink} href={payInvoiceHref(row.invoice)}>Pagar</Link>}
                  <button aria-label={`Ver detalle de la factura ${document}`} className={styles.iconButton} onClick={() => onOpen(row.invoice)} title='Ver detalle' type='button'>
                    <Icon color='currentColor' icon='IconArrowRight' size={16} />
                  </button>
                  </span>
                </TableCell>
              </Section>
            )
          })}
          titles={COLUMNS}
        />
      </div>

      {!loading && !errorMessage && items.length === 0 && (
        <div className={styles.tableEmpty} role='status'>
          <span aria-hidden='true' className={styles.tableEmptyIcon}><Icon color='currentColor' icon='IconInvoice' size={20} /></span>
          {filtered
            ? (
              <>
                <Text weight='bold'>Ninguna factura coincide con los filtros</Text>
                <button className={styles.textButton} onClick={onClearFilters} type='button'>Limpiar filtros</button>
              </>
            )
            : (
              <>
                <Text weight='bold'>Aún no hay facturas de proveedor</Text>
                <Text color='gray-dark' size='sm'>Registra la factura de la mercancía recibida o una compra directa.</Text>
                {canRegister && <button className={styles.textButton} onClick={onRegister} type='button'>Registrar la primera factura</button>}
              </>
            )}
        </div>
      )}

      {totalPages > 1 && (
        <div className={styles.pager}>
          <Text color='gray-dark' size='sm'>
            {formatRange(page, pageSize, items.length, total)}
          </Text>
          <Pagination
            currentPage={Math.min(page, totalPages)}
            handleNextPage={() => { if (!loading && page < totalPages) {onPage(page + 1)} }}
            handleOnClick={value => { if (!loading) {onPage(value)} }}
            handlePrevPage={() => { if (!loading && page > 1) {onPage(page - 1)} }}
            isVisableButtonLeft={page > 1}
            isVisableButtonRight={page < totalPages}
            isVisableButtons
            items={pages}
            loading={loading}
            size='sm'
          />
        </div>
      )}
    </section>
  )
}

const formatRange = (page: number, pageSize: number, count: number, total: number): string => {
  const start = count ? (page - 1) * pageSize + 1 : 0
  return `${start}–${(page - 1) * pageSize + count} de ${total}`
}
