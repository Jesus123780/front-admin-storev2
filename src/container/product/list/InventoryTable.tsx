'use client'

import { Section, Table } from 'pkg-components'
import { type ReactNode } from 'react'

import type { InventoryColumn, InventoryProduct } from './inventory'
import type { InventoryCellRenderers } from './InventoryCells'
import styles from './inventoryTable.module.css'

const SKELETON_COUNT = 6
const SKELETON_ROWS = Array.from({ length: SKELETON_COUNT }, (_, index) => ({ __skeletonKey: `skeleton-${index}` }))

type SkeletonRow = (typeof SKELETON_ROWS)[number]
const isSkeleton = (row: unknown): row is SkeletonRow => typeof (row as SkeletonRow).__skeletonKey === 'string'

export interface InventoryTableProps<T extends InventoryProduct> {
  rows: T[]
  columns: InventoryColumn[]
  cells: InventoryCellRenderers<T>
  /** Clave única y estable de la fila (p. ej. `${kind}:${id}` cuando conviven tipos). */
  rowKey: (row: T) => string
  /** Primera carga sin datos: filas esqueleto. */
  initialLoading?: boolean
}

const SkeletonCells = ({ columns }: { columns: InventoryColumn[] }) => (
  <>
    {columns.map(column => (
      <div className={styles.cell} key={column.id} style={{ justifyContent: column.justify ?? 'flex-start' }}>
        {column.id === 'product'
          ? (
            <div className={styles.product}>
              <span className={`${styles.skeleton} ${styles.skeleton_thumb}`} />
              <span className={styles.product_text}>
                <span className={styles.skeleton} style={{ width: '9rem' }} />
                <span className={styles.skeleton} style={{ width: '6rem' }} />
              </span>
            </div>
            )
          : column.id === 'actions' ? null : <span className={styles.skeleton} style={{ width: '70%' }} />}
      </div>
    ))}
  </>
)

/**
 * Tabla del listado de inventario sobre Table/Section de pkg-components. No
 * conoce reglas de negocio: columnas, celdas y clave de fila llegan por props.
 */
export const InventoryTable = <T extends InventoryProduct>({
  rows, columns, cells, rowKey, initialLoading = false
}: InventoryTableProps<T>) => {
  const renderBody = (bodyRows: unknown[], tableTitles: unknown[]) => {
    const visibleColumns = tableTitles as InventoryColumn[]
    return (bodyRows as Array<T | SkeletonRow>).map(row => isSkeleton(row)
      ? (
        <Section aria-hidden='true' columnWidth={visibleColumns} key={row.__skeletonKey} odd>
          <SkeletonCells columns={visibleColumns} />
        </Section>
        )
      : (
        <Section columnWidth={visibleColumns} key={rowKey(row)} odd>
          {visibleColumns.map(column => (
            <div
              className={styles.cell}
              data-column-id={column.id}
              key={column.id}
              role='gridcell'
              style={{ justifyContent: column.justify ?? 'flex-start' }}
            >
              {cells[column.id]?.(row) ?? null}
            </div>
          ))}
        </Section>
        ))
  }

  return (
    <Table
      autoDetectColumnTypes={false}
      checkbox={false}
      data={initialLoading ? SKELETON_ROWS : rows}
      enableColumnDrag={false}
      enableColumnFormatting={false}
      enableColumnResize={false}
      enableKeyboardNav
      header
      loading={false}
      pointer={false}
      renderBody={renderBody}
      reorderBodyChildren={false}
      titles={columns}
    />
  )
}

interface InventoryTableCardProps {
  /** Recargando con datos ya visibles: barra de progreso y contenido atenuado. */
  refreshing?: boolean
  busy?: boolean
  progressLabel?: string
  children: ReactNode
  /** Estado vacío o de error, debajo del contenido. */
  footer?: ReactNode
}

/** Contenedor (tarjeta) del listado con indicador de recarga. */
export const InventoryTableCard = ({
  refreshing = false, busy = false, progressLabel = 'Actualizando', children, footer
}: InventoryTableCardProps) => (
  <div aria-busy={busy} className={styles.table_card}>
    {refreshing && <div aria-label={progressLabel} className={styles.progress} role='progressbar' />}
    <div className={refreshing ? styles.refreshing : undefined}>{children}</div>
    {footer}
  </div>
)

/** Caja del estado vacío/error con el espaciado del listado. */
export const InventoryTableEmpty = ({ children }: { children: ReactNode }) => (
  <div aria-live='polite' className={styles.empty}>{children}</div>
)
