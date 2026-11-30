'use client'

import type { OrderBoardColumnRule } from 'npm-pkg-hook'
import {
  Icon,
  Pagination,
  Section,
  Table,
  TableCell,
  type TableTitleColumn
} from 'pkg-components'
import React, {
 useEffect, useMemo, useState 
} from 'react'

import type { OrderRecord } from '../../../types'
import { formatCOP, formatOrderDate } from '../../../utils/orders'
import { financeOf } from '../../model/orderBoard'
import styles from './styles.module.css'

interface Props {
  /** Rows already filtered and grouped by the board model (same semantics as the board). */
  orders: OrderRecord[]
  columns: readonly OrderBoardColumnRule[]
  /** Same resolver as the board (boardColumnId first, legacy fallbacks after). */
  columnOf: (order: OrderRecord) => string | null
  onOpen: (code: string) => void
  onHistory?: (code: string) => void
  onCopy: (code: string) => void
  onPrint: (code: string) => void
  onPdf: (code: string) => void
  downloadingCode?: string | null
}

type Row = {
  code: string
  createdAt: string
  column: string
  columnColor: string | null
  finance: string
  financeTone: string | null
  items: number | null
  amount: number | null
}

const PAGE_SIZE = 25

const TITLES: TableTitleColumn[] = [
  { id: 'code', key: 'code', name: 'Orden', justify: 'flex-start', width: '1fr', sortable: true, minWidth: 120 },
  { id: 'createdAt', key: 'createdAt', name: 'Fecha', justify: 'flex-start', width: '1.1fr', sortable: true, dataType: 'datetime', minWidth: 140 },
  { id: 'column', key: 'column', name: 'Estado', justify: 'flex-start', width: '1fr', sortable: true, minWidth: 120 },
  { id: 'finance', key: 'finance', name: 'Situación financiera', justify: 'flex-start', width: '1.2fr', sortable: true, minWidth: 140 },
  { id: 'items', key: 'items', name: 'Productos', justify: 'flex-end', width: '.6fr', sortable: true, minWidth: 80 },
  { id: 'amount', key: 'amount', name: 'Importe', justify: 'flex-end', width: '.8fr', sortable: true, minWidth: 110 },
  { id: 'actions', key: 'actions', name: 'Acciones', justify: 'flex-end', width: '.9fr', resizable: false, sortable: false, minWidth: 132 }
]

/**
 * Orders table on the shared `Table` (sorting, resizing, column drag and a per-user
 * layout in local storage). The status and the financial label use the same model
 * as the board, so a fully refunded order never looks financially current here.
 */
export function ListOrders ({ orders, columns, columnOf, onOpen, onHistory, onCopy, onPrint, onPdf, downloadingCode }: Props) {
  const [page, setPage] = useState(1)
  const byId = useMemo(() => new Map(columns.map(c => [c.id, c])), [columns])

  const rows = useMemo((): Row[] => orders.map(order => {
    const finance = financeOf(order)
    const columnId = columnOf(order)
    const column = columnId ? byId.get(columnId) : undefined
    return {
      code: order.pCodeRef,
      createdAt: order.createdAt ?? '',
      column: column?.title ?? 'Sin clasificar',
      columnColor: column?.backgroundColor ?? null,
      finance: finance.label ?? (order.settlement?.state === 'PAID' ? 'Pagada' : order.settlement?.state === 'UNPAID' ? 'Sin cobrar' : '—'),
      financeTone: finance.tone,
      items: order.itemsCount ?? null,
      amount: finance.amount
    }
  }), [orders, byId, columnOf])

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  // A new query or filter can shrink the list: keep the page inside the range.
  useEffect(() => { if (page > totalPages) { setPage(totalPages) } }, [page, totalPages])

  if (rows.length === 0) { return null }

  return (
    <div className={styles.root}>
      <Table
        titles={TITLES}
        data={rows}
        pointer={false}
        enableKeyboardNav
        enableColumnResize
        enableColumnDrag
        columnStorageKey="venty.orders.table.v2"
        pagination={{ currentPage: page, totalPages, pageSize: PAGE_SIZE, mode: 'client' }}
        renderBody={(data: Row[], titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
          <Section key={row.code} columnWidth={titles}>
            <TableCell row={rowIndex} col={0}>
              <button type="button" className={styles.code} onClick={() => onOpen(row.code)}>#{row.code}</button>
            </TableCell>
            <TableCell row={rowIndex} col={1}>
              <span className={styles.muted}>{formatOrderDate(row.createdAt)}</span>
            </TableCell>
            <TableCell row={rowIndex} col={2}>
              <span className={styles.status}><i aria-hidden="true" style={{ background: row.columnColor ?? 'var(--color-neutral-gray-silver)' }} />{row.column}</span>
            </TableCell>
            <TableCell row={rowIndex} col={3}>
              <span className={styles.finance} data-tone={row.financeTone}>{row.finance}</span>
            </TableCell>
            <TableCell row={rowIndex} col={4}>
              <span className={styles.number}>{row.items ?? '—'}</span>
            </TableCell>
            <TableCell row={rowIndex} col={5}>
              <span className={styles.number}>{formatCOP(row.amount)}</span>
            </TableCell>
            <TableCell row={rowIndex} col={6}>
              <span className={styles.actions}>
                <button type="button" onClick={() => onCopy(row.code)} aria-label={`Copiar código ${row.code}`} title="Copiar código"><Icon icon="IconCopy" size={16} color="currentColor" /></button>
                <button type="button" onClick={() => onPrint(row.code)} aria-label={`Imprimir ${row.code}`} title="Imprimir"><Icon icon="IconPrint" size={16} color="currentColor" /></button>
                <button type="button" onClick={() => onPdf(row.code)} disabled={downloadingCode === row.code} aria-label={`Descargar PDF de ${row.code}`} title="Descargar PDF"><Icon icon="IconPdf" size={16} color="currentColor" /></button>
                {onHistory && <button type="button" onClick={() => onHistory(row.code)} aria-label={`Historial de estados de ${row.code}`} title="Historial de estados"><Icon icon="IconHistory" size={16} color="currentColor" /></button>}
                <button type="button" onClick={() => onOpen(row.code)} aria-label={`Abrir ${row.code}`} title="Abrir detalle"><Icon icon="IconArrowRight" size={16} color="currentColor" /></button>
              </span>
            </TableCell>
          </Section>
        ))}
      />
      {totalPages > 1 && (
        <Pagination
          currentPage={page}
          items={Array.from({ length: totalPages }, (_, index) => index + 1)}
          isVisableButtons
          isVisableButtonLeft={page > 1}
          isVisableButtonRight={page < totalPages}
          handleOnClick={(value: number) => setPage(value)}
          handlePrevPage={() => setPage(current => Math.max(1, current - 1))}
          handleNextPage={() => setPage(current => Math.min(totalPages, current + 1))}
        />
      )}
    </div>
  )
}
