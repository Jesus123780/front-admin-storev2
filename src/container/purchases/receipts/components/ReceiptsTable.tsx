'use client'

import type { GoodsReceipt } from 'npm-pkg-hook'
import {
  formatExactMoney,
  formatNumber,
  getGlobalStyle,
  Icon,
  Section,
  StatusTag,
  Table,
  TableCell,
  type TableSortChange,
  type TableTitleColumn,
  Tooltip,
  useDateFormatter
} from 'pkg-components'
import { memo } from 'react'

import {
  calendarDay,
  pendingLabel,
  RECEIPT_BILLING,
  RECEIPT_STATUS
} from '../receipt-format'
import styles from '../receipts.module.css'

/** Anchos fijos para datos cortos y fracción para el proveedor: el espacio sobrante va a la columna con texto. */
const RECEIPT_COLUMNS: TableTitleColumn[] = [
  { id: 'number', key: 'number', name: 'N.º', width: '140px', minWidth: 136, maxWidth: 140, justify: 'flex-start', sortable: true },
  { id: 'supplier', key: 'supplierName', name: 'Proveedor', width: '1.4fr', minWidth: 180, maxWidth: 420, justify: 'flex-start', sortable: false },
  { id: 'order', key: 'purchaseOrderNumber', name: 'Orden', width: '92px', minWidth: 84, maxWidth: 140, justify: 'flex-start', sortable: false },
  { id: 'products', key: 'units', name: 'Productos', width: '128px', minWidth: 112, maxWidth: 180, justify: 'flex-start', sortable: false },
  { id: 'cost', key: 'cost', name: 'Costo', width: '164px', minWidth: 148, maxWidth: 220, justify: 'flex-end', sortable: true },
  { id: 'date', key: 'accountingDate', name: 'Fecha', width: '136px', minWidth: 128, maxWidth: 180, justify: 'flex-start', sortable: true },
  { id: 'status', key: 'status', name: 'Estado', width: '132px', minWidth: 124, maxWidth: 170, justify: 'flex-start', sortable: false },
  { id: 'billing', key: 'billingStatus', name: 'Facturación', width: '176px', minWidth: 160, maxWidth: 240, justify: 'flex-start', sortable: false },
  { id: 'actions', key: '', name: 'Acciones', width: '120px', minWidth: 112, maxWidth: 140, justify: 'flex-start', sortable: false, resizable: false, draggable: false }
]

export interface ReceiptsTablePermissions {
  canInvoice: boolean
  canOpenOrders: boolean
}

interface ReceiptsTableProps {
  receipts: GoodsReceipt[]
  page: number
  totalPages: number
  pageSize: number
  loading: boolean
  selectedId: string | null
  permissions: ReceiptsTablePermissions
  onSortChange: (sort: TableSortChange[]) => void
  onView: (receipt: GoodsReceipt) => void
  onInvoice: (receipt: GoodsReceipt) => void
  onOpenOrder: (receipt: GoodsReceipt) => void
}

const Missing = () => <span aria-label='Sin dato' className={styles.missing}>—</span>

const ReceiptsTableComponent = ({
  receipts, page, totalPages, pageSize, loading, selectedId, permissions, onSortChange, onView, onInvoice, onOpenOrder
}: ReceiptsTableProps) => {
  const { formatDate } = useDateFormatter()

  return (
    <Table
      autoDetectColumnTypes={false}
      checkbox={false}
      columnStorageKey='purchases.receipts.columns.v6'
      data={receipts}
      enableColumnDrag
      enableColumnFormatting={false}
      enableColumnResize
      enableKeyboardNav
      header
      loading={loading}
      multiColumnSort={false}
      onSortChange={onSortChange}
      pagination={{ currentPage: page, totalPages, pageSize, mode: 'server' }}
      pointer={false}
      renderBody={(rows: GoodsReceipt[], titles: TableTitleColumn[], indexFirstElem: number) => rows.map((receipt, index) => {
        const rowIndex = indexFirstElem + index
        const billing = RECEIPT_BILLING[receipt.billingStatus]
        const status = RECEIPT_STATUS[receipt.status]
        const date = calendarDay(receipt.accountingDate)
        const canInvoice = permissions.canInvoice && receipt.status === 'POSTED' && receipt.pendingUnits > 0
        const products = receipt.lines.length
        return (
          <Section
            aria-selected={selectedId === receipt.id}
            className={`${styles.row} ${selectedId === receipt.id ? styles.rowSelected : ''}`}
            columnWidth={titles}
            key={receipt.id}
            padding='6px 0px'
          >
            <TableCell col={0} row={rowIndex}>
              <button className={styles.receiptLink} onClick={() => onView(receipt)} title="Ver detalle" type="button">
                #{receipt.number}
              </button>
            </TableCell>
            <TableCell col={1} row={rowIndex}>
              <span className={styles.primaryText} title={receipt.supplierName ?? undefined}>{receipt.supplierName ?? <Missing />}</span>
            </TableCell>
            <TableCell col={2} row={rowIndex}>
              {receipt.purchaseOrderNumber !== null
                ? <span className={styles.primaryText}>OC #{receipt.purchaseOrderNumber}</span>
                : <span className={styles.secondaryText}>Directa</span>}
            </TableCell>
            <TableCell col={3} row={rowIndex}>
              <span className={styles.cellStack}>
                <span className={styles.primaryText}>{formatNumber(receipt.units)} {receipt.units === 1 ? 'unidad' : 'unidades'}</span>
                <span className={styles.secondaryText}>{products} {products === 1 ? 'producto' : 'productos'}</span>
              </span>
            </TableCell>
            <TableCell col={4} row={rowIndex}>
              <span className={styles.numeric}>{formatExactMoney(receipt.cost)}</span>
            </TableCell>
            <TableCell col={5} row={rowIndex}>
              <span className={styles.dateText}>{date ? formatDate(date) : receipt.accountingDate}</span>
            </TableCell>
            <TableCell col={6} row={rowIndex}>
              <StatusTag label={status.label} size='sm' tone={status.tone} />
            </TableCell>
            <TableCell col={7} row={rowIndex}>
              {billing
                ? (
                  <span className={styles.cellStack}>
                    <StatusTag label={billing.label} size='sm' tone={billing.tone} />
                    {receipt.pendingUnits > 0 && <span className={styles.secondaryText}>{pendingLabel(receipt.pendingUnits, receipt.units)}</span>}
                  </span>
                )
                : <Missing />}
            </TableCell>
            <TableCell col={8} row={rowIndex}>
              <div aria-label={`Acciones de la recepción ${receipt.number}`} className={styles.rowActions} role='group'>
                <RowAction icon='IconShowEye' label={`Ver detalle de la recepción ${receipt.number}`} onClick={() => onView(receipt)} tooltip='Ver detalle' />
                {canInvoice && <RowAction icon='IconInvoice' label={`Facturar la recepción ${receipt.number}`} onClick={() => onInvoice(receipt)} tooltip='Facturar unidades pendientes' />}
                {permissions.canOpenOrders && receipt.purchaseOrderId && (
                  <RowAction icon='IconLink' label={`Abrir la orden de compra ${receipt.purchaseOrderNumber ?? ''}`} onClick={() => onOpenOrder(receipt)} tooltip='Abrir orden de compra' />
                )}
              </div>
            </TableCell>
          </Section>
        )
      })}
      titles={RECEIPT_COLUMNS}
    />
  )
}

const RowAction = ({ icon, label, tooltip, onClick }: { icon: string, label: string, tooltip: string, onClick: () => void }) => (
  <Tooltip portal position='top' text={tooltip}>
    <span className={styles.actionSlot}>
      <button aria-label={label} className={styles.actionButton} onClick={event => { event.stopPropagation(); onClick() }} type='button'>
        <Icon color={getGlobalStyle('--color-primary-red')} icon={icon} size={18} />
      </button>
    </span>
  </Tooltip>
)

export const ReceiptsTable = memo(ReceiptsTableComponent)
