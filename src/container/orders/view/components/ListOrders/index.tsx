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
import React, { useMemo } from 'react'

import { NoticeBadge, useOrderNoticesContext } from '../../../notifications'
import type { OrderRecord } from '../../../types'
import { formatCOP, formatOrderDate } from '../../../utils/orders'
import { useCompactWidth } from '../../hooks/useCompactWidth'
import { financeOf, financialBadgeOf } from '../../model/orderBoard'
import { OrderCard } from '../ViewOrder/OrderCard'
import styles from './styles.module.css'

interface Props {
  /** Rows of the current server page, in board order (same semantics as the board). */
  orders: OrderRecord[]
  /** Server page (getSalesStoreBoard): the list never holds more than one page. */
  page: number
  totalPages: number
  onPage: (page: number) => void
  columns: readonly OrderBoardColumnRule[]
  /** Same resolver as the board (boardColumnId first, legacy fallbacks after). */
  columnOf: (order: OrderRecord) => string | null
  onOpen: (code: string) => void
  onHistory?: (code: string) => void
  onCopy: (code: string) => void
  onPrint: (code: string) => void
  onPdf: (code: string) => void
  downloadingCode?: string | null
  /** payId → payment method name (cards of the phone composition). */
  paymentNames?: ReadonlyMap<string, string>
}

type Row = {
  code: string
  createdAt: string
  columnId: string | null
  column: string
  columnColor: string | null
  finance: string
  financeTone: string | null
  items: number | null
  amount: number | null
}

const TITLES: TableTitleColumn[] = [
  { id: 'code', key: 'code', name: 'Orden', justify: 'flex-start', width: '1fr', sortable: true, minWidth: 120 },
  { id: 'createdAt', key: 'createdAt', name: 'Fecha', justify: 'flex-start', width: '1.1fr', sortable: true, dataType: 'datetime', minWidth: 140 },
  { id: 'column', key: 'column', name: 'Seguimiento', justify: 'flex-start', width: '1fr', sortable: true, minWidth: 120 },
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
export function ListOrders ({ orders, page, totalPages, onPage, columns, columnOf, onOpen, onHistory, onCopy, onPrint, onPdf, downloadingCode, paymentNames }: Props) {
  // A seven-column table does not fit a phone: there each order is a card (same data and actions).
  const [rootRef, compact] = useCompactWidth<HTMLDivElement>()
  const { openSend } = useOrderNoticesContext()
  const byId = useMemo(() => new Map(columns.map(c => [c.id, c])), [columns])

  const rows = useMemo((): Row[] => orders.map(order => {
    const finance = financeOf(order)
    const money = financialBadgeOf(order)
    const columnId = columnOf(order)
    const column = columnId ? byId.get(columnId) : undefined
    // A financial lane is not a stage: those orders are outside the operational flow.
    const operational = column?.category === 'INTERNAL'
    return {
      code: order.pCodeRef,
      createdAt: order.createdAt ?? '',
      columnId,
      column: operational ? column.title : column ? 'Sin etapa' : 'Etapa no válida',
      columnColor: operational ? column.backgroundColor ?? null : null,
      finance: money ? `${money.label}${money.refundPending ? ' · reembolso pendiente' : ''}` : '—',
      financeTone: money?.tone ?? null,
      items: order.itemsCount ?? null,
      amount: finance.amount
    }
  }), [orders, byId, columnOf])

  if (rows.length === 0) { return null }

  return (
    <div ref={rootRef} className={styles.root}>
      {compact
        ? (
          <ul className={styles.cards} aria-label="Pedidos">
            {orders.map((order, index) => (
              <li key={order.pCodeRef}>
                <OrderCard
                  layout="list"
                  order={order}
                  stage={{ title: rows[index].column, color: rows[index].columnColor }}
                  paymentName={order.payId ? paymentNames?.get(String(order.payId)) ?? null : null}
                  onOpen={onOpen}
                  onHistory={onHistory}
                  onCopy={onCopy}
                  onPrint={onPrint}
                  onPdf={onPdf}
                  busyPdf={downloadingCode === order.pCodeRef}
                />
              </li>
            ))}
          </ul>
          )
        : (
      <Table
        titles={TITLES}
        data={rows}
        pointer={false}
        enableKeyboardNav
        enableColumnResize
        enableColumnDrag
        columnStorageKey="pos.orders.table.v2"
        pagination={{ currentPage: page, totalPages: Math.max(1, totalPages), pageSize: rows.length, mode: 'server' }}
        renderBody={(data: Row[], titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
          <Section key={row.code} columnWidth={titles}>
            <TableCell row={rowIndex} col={0}>
              <button type="button" className={styles.code} onClick={() => onOpen(row.code)}>#{row.code}</button>
            </TableCell>
            <TableCell row={rowIndex} col={1}>
              <span className={styles.muted}>{formatOrderDate(row.createdAt)}</span>
            </TableCell>
            <TableCell row={rowIndex} col={2}>
              <span className={styles.status}><i aria-hidden="true" style={{ background: row.columnColor ?? 'var(--color-neutral-gray-silver)' }} />{row.column}<NoticeBadge code={row.code} columnId={row.columnId} /></span>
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
                <button type="button" onClick={() => onPdf(row.code)} disabled={downloadingCode === row.code} aria-label={`Descargar PDF de ${row.code}`} title="Descargar PDF"><Icon icon="IconDownload" size={16} color="currentColor" /></button>
                {onHistory && <button type="button" onClick={() => onHistory(row.code)} aria-label={`Historial de estados de ${row.code}`} title="Historial de estados"><Icon icon="IconHistory" size={16} color="currentColor" /></button>}
                {openSend && <button type="button" onClick={() => openSend(row.code)} aria-label={`Enviar estado de ${row.code} por WhatsApp`} title="Enviar estado por WhatsApp"><Icon icon="IconWhatsApp" size={16} color="currentColor" /></button>}
                <button type="button" onClick={() => onOpen(row.code)} aria-label={`Abrir ${row.code}`} title="Abrir detalle"><Icon icon="IconArrowRight" size={16} color="currentColor" /></button>
              </span>
            </TableCell>
          </Section>
        ))}
      />
          )}
      {totalPages > 1 && (
        <Pagination
          currentPage={page}
          items={Array.from({ length: totalPages }, (_, index) => index + 1)}
          isVisableButtons
          isVisableButtonLeft={page > 1}
          isVisableButtonRight={page < totalPages}
          handleOnClick={(value: number) => onPage(value)}
          handlePrevPage={() => onPage(Math.max(1, page - 1))}
          handleNextPage={() => onPage(Math.min(totalPages, page + 1))}
        />
      )}
    </div>
  )
}
