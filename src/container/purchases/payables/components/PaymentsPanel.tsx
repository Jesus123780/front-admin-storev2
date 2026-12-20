'use client'

import type { SupplierPayment } from 'npm-pkg-hook'
import {
 Icon, Section, StatusTag, Table, TableCell, type TableTitleColumn, Tooltip 
} from 'pkg-components'

import {
 isZero, METHOD_LABEL, money 
} from '../format'
import styles from '../payables.module.css'
import { PagerFooter } from './PagerFooter'
import {
 EmptyState, ErrorState, RowsSkeleton 
} from './SectionState'

export const PAYMENTS_PAGE_SIZE = 20

const COLUMNS: TableTitleColumn[] = [
  { id: 'number', key: 'number', name: 'Pago', justify: 'flex-start', width: '84px', minWidth: 84 },
  { id: 'supplier', key: 'supplierName', name: 'Proveedor', justify: 'flex-start', width: 'minmax(180px, 1.6fr)', minWidth: 180 },
  { id: 'date', key: 'accountingDate', name: 'Fecha', justify: 'flex-start', width: '108px', minWidth: 108 },
  { id: 'method', key: 'method', name: 'Medio', justify: 'flex-start', width: 'minmax(140px, 1fr)', minWidth: 140 },
  { id: 'reference', key: 'reference', name: 'Referencia', justify: 'flex-start', width: 'minmax(120px, 1fr)', minWidth: 120 },
  { id: 'amount', key: 'amount', name: 'Valor pagado', justify: 'flex-end', width: 'minmax(112px, 1fr)', minWidth: 112 },
  { id: 'applied', key: 'applied', name: 'Aplicado', justify: 'flex-end', width: 'minmax(112px, 1fr)', minWidth: 112 },
  { id: 'advance', key: 'unapplied', name: 'Anticipo', justify: 'flex-end', width: 'minmax(104px, 1fr)', minWidth: 104 },
  { id: 'status', key: 'status', name: 'Estado', justify: 'flex-start', width: '116px', minWidth: 116 },
  { id: 'actions', key: '', name: 'Acciones', justify: 'flex-end', width: '72px', minWidth: 72 }
]

interface PaymentsPanelProps {
  items: SupplierPayment[]
  total: number
  page: number
  onPage: (page: number) => void
  loading: boolean
  refreshing: boolean
  errorMessage: string | null
  networkError: boolean
  onRetry: () => void
  /** Proveedor con el que se filtra (desde «Ver pagos» de una fila). */
  supplierFilter: { id: string, name: string } | null
  onClearSupplier: () => void
  onOpen: (payment: SupplierPayment) => void
}

/** Historial de pagos con paginación de servidor. El detalle (distribución y asientos) se abre en un diálogo. */
export const PaymentsPanel = ({
  items, total, page, onPage, loading, refreshing, errorMessage, networkError, onRetry, supplierFilter, onClearSupplier, onOpen
}: PaymentsPanelProps) => {
  const firstLoad = loading && !refreshing
  return (
    <>
      {supplierFilter && (
        <div className={styles.toolbar}>
          <span className={styles.chip}>
            Proveedor: {supplierFilter.name}
            <button aria-label='Quitar filtro de proveedor' className={styles.chipClear} onClick={onClearSupplier} type='button'>×</button>
          </span>
        </div>
      )}

      {errorMessage && <ErrorState message={errorMessage} networkError={networkError} onRetry={onRetry} retrying={loading} />}

      <div className={styles.tableCard}>
        {firstLoad && items.length === 0 && !errorMessage && <RowsSkeleton label='Cargando historial de pagos' />}
        {!firstLoad && !errorMessage && items.length === 0 && (
          supplierFilter
            ? <EmptyState text='Este proveedor aún no tiene pagos registrados.' title='Sin pagos para este proveedor' />
            : <EmptyState text='Los pagos a proveedores que registres aparecerán aquí con su distribución entre facturas.' title='Aún no hay pagos a proveedores' />
        )}
        {items.length > 0 && (
          <Table
            data={items}
            enableKeyboardNav
            loading={refreshing}
            pagination={{ currentPage: page, totalPages: Math.max(1, Math.ceil(total / PAYMENTS_PAGE_SIZE)), pageSize: PAYMENTS_PAGE_SIZE, mode: 'server' }}
            pointer={false}
            renderBody={(rows: SupplierPayment[], titles: TableTitleColumn[], first: number) => rows.map((payment, index) => {
              const rowIndex = first + index
              const posted = payment.status === 'POSTED'
              return (
                <Section columnWidth={titles} key={payment.id} odd padding='8px 0px'>
                  <TableCell col={0} row={rowIndex}>
                    <button aria-label={`#${payment.number}`} className={styles.linkButton} onClick={() => onOpen(payment)} type='button'>#{payment.number}</button>
                  </TableCell>
                  <TableCell col={1} row={rowIndex}><span className={styles.name} title={payment.supplierName ?? ''}>{payment.supplierName ?? '—'}</span></TableCell>
                  <TableCell col={2} row={rowIndex}><span className={styles.tabular}>{payment.accountingDate}</span></TableCell>
                  <TableCell col={3} row={rowIndex}>
                    <span className={styles.supplierCell}><Icon color='currentColor' icon={payment.method === 'CASH' ? 'IconBanknote' : 'IconTransfer'} size={14} /><span className={styles.meta}>{METHOD_LABEL[payment.method]}</span></span>
                  </TableCell>
                  <TableCell col={4} row={rowIndex}><span className={styles.meta} title={payment.reference ?? ''}>{payment.reference ?? '—'}</span></TableCell>
                  <TableCell col={5} row={rowIndex}><span className={`${styles.amount} ${styles.amountStrong}`}>{money(payment.amount)}</span></TableCell>
                  <TableCell col={6} row={rowIndex}><span className={styles.amount}>{isZero(payment.applied) ? '—' : money(payment.applied)}</span></TableCell>
                  <TableCell col={7} row={rowIndex}><span className={`${styles.amount} ${isZero(payment.unapplied) ? styles.amountZero : styles.amountAdvance}`}>{isZero(payment.unapplied) ? '—' : money(payment.unapplied)}</span></TableCell>
                  <TableCell col={8} row={rowIndex}><StatusTag label={posted ? 'Registrado' : 'Anulado'} size='sm' tone={posted ? 'success' : 'failed'} /></TableCell>
                  <TableCell col={9} row={rowIndex}>
                    <div className={styles.rowActions}>
                      <Tooltip portal position='top' text='Ver distribución y asientos'>
                        <button aria-label={`Ver detalle del pago ${payment.number}`} className={styles.iconButton} onClick={() => onOpen(payment)} type='button'>
                          <Icon color='currentColor' icon='IconShowEye' size={14} />
                        </button>
                      </Tooltip>
                    </div>
                  </TableCell>
                </Section>
              )
            })}
            titles={COLUMNS}
          />
        )}
        <PagerFooter loading={loading} noun='pagos' onPage={onPage} page={page} pageSize={PAYMENTS_PAGE_SIZE} shown={items.length} total={total} />
      </div>
    </>
  )
}
