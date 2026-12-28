'use client'

import {
  Section, Skeleton, Table, TableCell, type TableTitleColumn
} from 'pkg-components'
import React from 'react'

import { UnitCardsProvider } from '@/components/UnitIdentity'

import type { RefundLineView } from '../OrderRefundView'
import { type ColumnKey, InventoryRow } from './InventoryRow'
import { lineStatus, STATUS_VIEW } from './inventoryStatus'
import styles from './RefundInventory.module.css'

/** Filas visibles por tanda; con cientos o miles de productos se cargan bajo demanda. */
export const PAGE_SIZE = 25
/** Anchos (px del contenedor) desde los que caben las columnas secundarias. */
const FULL_WIDTH = 660
const MEDIUM_WIDTH = 420

const column = (key: ColumnKey, name: string, width: string, justify: TableTitleColumn['justify'] = 'flex-end'): TableTitleColumn => ({
  id: key, key, name, width, justify, sortable: false, draggable: false, resizable: false, arrow: false
})

const COLUMNS: Record<'full' | 'medium' | 'narrow', TableTitleColumn[]> = {
  full: [
    column('product', 'Producto', '1fr', 'flex-start'),
    column('sold', 'Vendidas', '76px'),
    column('returned', 'Devueltas', '84px'),
    column('remaining', 'Restantes', '84px'),
    column('status', 'Inventario', '148px', 'flex-start'),
    column('toggle', '', '44px', 'center')
  ],
  medium: [
    column('product', 'Producto', '1fr', 'flex-start'),
    column('returned', 'Devueltas', '84px'),
    column('status', 'Inventario', '148px', 'flex-start'),
    column('toggle', '', '44px', 'center')
  ],
  narrow: [
    column('product', 'Producto', '1fr', 'flex-start'),
    column('status', 'Inventario', '140px', 'flex-start'),
    column('toggle', '', '40px', 'center')
  ]
}

const useContainerWidth = (ref: React.RefObject<HTMLDivElement | null>): number => {
  const [width, setWidth] = React.useState(0)
  React.useLayoutEffect(() => {
    const node = ref.current
    if (!node) {return}
    setWidth(node.clientWidth)
    if (typeof ResizeObserver === 'undefined') {return}
    const observer = new ResizeObserver(([entry]) => { setWidth(Math.round(entry.contentRect.width)) })
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [ref])
  return width
}

type Props = {
  lines: RefundLineView[]
  kardexVerified: boolean
  loading?: boolean
  corrected?: boolean
}

export const InventoryTable = ({ lines, kardexVerified, loading = false, corrected = false }: Props) => {
  const wrapperRef = React.useRef<HTMLDivElement>(null)
  const width = useContainerWidth(wrapperRef)
  const columns = width === 0 || width >= FULL_WIDTH ? COLUMNS.full : width >= MEDIUM_WIDTH ? COLUMNS.medium : COLUMNS.narrow
  const titles = React.useMemo(() => corrected
    ? columns.map(title => title.key === 'returned' ? { ...title, name: 'Revertidas' } : title)
    : columns, [columns, corrected])
  const [openIds, setOpenIds] = React.useState<ReadonlySet<string>>(() => new Set())
  const [visible, setVisible] = React.useState(PAGE_SIZE)

  // Las excepciones primero (orden estable): no hace falta expandir para encontrarlas.
  const ordered = React.useMemo(() => lines
    .map((line, index) => ({ line, index, rank: STATUS_VIEW[lineStatus(line, kardexVerified)].rank }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(item => item.line), [lines, kardexVerified])

  const onToggle = React.useCallback((id: string) => {
    setOpenIds(current => {
      const next = new Set(current)
      if (next.has(id)) {next.delete(id)} else {next.add(id)}
      return next
    })
  }, [])

  const shown = ordered.slice(0, visible)
  const hidden = ordered.length - shown.length

  const renderBody = React.useCallback((rows: RefundLineView[], bodyTitles: TableTitleColumn[]) => rows.map((line, index) => (
    <InventoryRow
      key={line.shoppingCartId}
      line={line}
      rowIndex={index}
      titles={bodyTitles}
      kardexVerified={kardexVerified}
      corrected={corrected}
      open={openIds.has(line.shoppingCartId)}
      onToggle={onToggle}
    />
  )), [corrected, kardexVerified, onToggle, openIds])

  const renderSkeleton = React.useCallback((_rows: unknown[], bodyTitles: TableTitleColumn[]) =>
    Array.from({ length: 3 }, (_, index) => (
      <Section key={index} columnWidth={bodyTitles} padding="0" className={styles.row} aria-hidden="true">
        {bodyTitles.map((title, col) => (
          <TableCell key={title.id ?? col} col={col} row={index}>
            <span className={styles.skeletonCell}>
              {title.key !== 'toggle' && <Skeleton height={12} width={title.key === 'product' ? '70%' : '60%'} borderRadius="6px" />}
            </span>
          </TableCell>
        ))}
      </Section>
    )), [])

  return (
    <UnitCardsProvider units={shown.map(line => ({ unitId: line.catalogProductId }))}>
      <div className={styles.tableWrap} ref={wrapperRef}>
        <Table
          className={styles.table}
          data={loading ? [{}, {}, {}] : shown}
          loading={loading}
          titles={titles}
          pointer={false}
          enableColumnDrag={false}
          enableColumnResize={false}
          enableColumnFormatting={false}
          autoDetectColumnTypes={false}
          enableKeyboardNav={false}
          minColumnWidth={40}
          renderBody={loading ? renderSkeleton : renderBody}
        />
        {hidden > 0 && !loading && (
          <button type="button" className={styles.more} onClick={() => { setVisible(current => current + PAGE_SIZE) }}>
            Mostrar {Math.min(PAGE_SIZE, hidden)} más · quedan {hidden}
          </button>
        )}
      </div>
    </UnitCardsProvider>
  )
}
