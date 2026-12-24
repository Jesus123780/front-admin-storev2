'use client'

import { useQuery } from '@apollo/client'
import { useRouter } from 'next/navigation'
import {
  Button, EmptyData, getGlobalStyle, Icon, type ModalOrigin, Pagination, Text, useDateFormatter
} from 'pkg-components'
import { useMemo, useState } from 'react'

import { inventoryColumns, type InventoryColumnId } from '@/container/product/list/inventory'
import { PRODUCT_CATEGORIES } from '@/container/product/list/inventory.queries'
import { inventoryCells, ProductCell } from '@/container/product/list/InventoryCells'
import { InventoryTable, InventoryTableCard, InventoryTableEmpty } from '@/container/product/list/InventoryTable'
import tableStyles from '@/container/product/list/inventoryTable.module.css'
import { BarcodeZoomModal, formatCount } from '@/container/product/list/ProductActions'
import { useLowStockThreshold } from '@/container/product/list/useLowStockThreshold'
import { useAccess } from '@/context/AccessContext'

import { buildPaginationItems } from '../../management/helpers'
import { GET_MANAGED_UNITS_IN_STOCK, GET_STOCK_RECONCILIATION } from './queries'
import styles from './styles.module.css'
import {
  type ManagedUnit, toUnitInventoryRow, type UnitInventoryRow, unitRowKey
} from './unitRows'

const PAGE_SIZE = 50

const UNIT_COLUMN_IDS: InventoryColumnId[] = [
  'product', 'code', 'category', 'price', 'sold', 'info', 'value', 'stock', 'status', 'updated', 'actions'
]

// Mismas columnas que el listado general; ordenables las que ya lo eran aquí (orden sobre la página cargada).
const COLUMNS = inventoryColumns(UNIT_COLUMN_IDS, {
  product: { key: 'pName', sortable: true },
  stock: { key: 'stock', sortable: true },
  price: { key: 'ProPrice', sortable: true },
  actions: { width: '96px', minWidth: 96 }
})

const KIND_LABEL: Record<UnitInventoryRow['kind'], string> = { PRODUCT: 'Producto', EXTRA: 'Complemento' }

interface StockReconciliationRow {
  pId: string
  pName?: string | null
  stock: number
  kardex: number
  difference: number
}
const RECONCILIATION_PREVIEW = 5

interface ManagedUnitsResult {
  getManagedUnitsInStock?: {
    data?: Array<ManagedUnit | null> | null
    pagination?: { totalRecords?: number, totalPages?: number, currentPage?: number } | null
  } | null
}

/** Ruta de edición de cada tipo: el producto, o el complemento dentro de su producto dueño. */
export const editHrefOf = (row: UnitInventoryRow): string | null => {
  if (row.kind === 'PRODUCT') {return `/products/edit?pId=${encodeURIComponent(row.unitId)}`}
  return row.ownerId
    ? `/products/edit?pId=${encodeURIComponent(row.ownerId)}&open=extras&extraId=${encodeURIComponent(row.unitId)}`
    : null
}

/**
 * Existencias (/products/units): productos y complementos con control de inventario y
 * unidades disponibles. Usa la tabla del listado general; aquí solo viven la consulta,
 * el tipo de unidad, la paginación y las acciones de edición de cada tipo.
 */
export const InventoryUnits = () => {
  const router = useRouter()
  const { formatDateTime } = useDateFormatter()
  const { canOperation } = useAccess()
  const canEdit = canOperation('editProductFoods')
  const lowStockThreshold = useLowStockThreshold()
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState<{ product: UnitInventoryRow, origin: ModalOrigin | null } | null>(null)

  const { data, previousData, loading, error } = useQuery<ManagedUnitsResult>(GET_MANAGED_UNITS_IN_STOCK, {
    fetchPolicy: 'cache-and-network',
    notifyOnNetworkStatusChange: true,
    // Un fallo parcial (p. ej. reservas en mesa) no debe tumbar el listado: se pinta lo que llegó.
    errorPolicy: 'all',
    variables: { page, pageSize: PAGE_SIZE }
  })
  const { data: categoriesData } = useQuery<{ catProductsAll?: Array<{ carProId: string, pName: string }> | null }>(
    PRODUCT_CATEGORIES,
    { fetchPolicy: 'cache-first' }
  )

  // R7.01: aviso de kardex descuadrado (stock ≠ Σ movimientos). Sin permiso o con error, no se muestra.
  const { data: reconciliationData } = useQuery(GET_STOCK_RECONCILIATION, { fetchPolicy: 'cache-and-network', errorPolicy: 'ignore' })
  const unreconciled: StockReconciliationRow[] = reconciliationData?.stockReconciliation ?? []

  // Conserva la página anterior mientras llega la siguiente (sin parpadeo).
  const source = data ?? previousData
  const rows = useMemo(
    () => (source?.getManagedUnitsInStock?.data ?? [])
      .filter((unit): unit is ManagedUnit => Boolean(unit))
      .map(toUnitInventoryRow),
    [source]
  )
  const pagination = source?.getManagedUnitsInStock?.pagination ?? {}
  const totalRecords = Number(pagination.totalRecords ?? 0)
  const totalPages = Math.max(1, Number(pagination.totalPages ?? 1))
  const currentPage = Number(pagination.currentPage ?? page)
  const paginationItems = useMemo(() => buildPaginationItems(totalPages), [totalPages])
  const initialLoading = loading && !source
  const refreshing = loading && Boolean(source)
  const loadFailed = Boolean(error) && !source?.getManagedUnitsInStock

  const categoryNames = useMemo(
    () => new Map((categoriesData?.catProductsAll ?? []).map(item => [item.carProId, item.pName])),
    [categoriesData]
  )

  const changePage = (next: number) => setPage(Math.min(Math.max(1, next), totalPages))

  const cells = {
    ...inventoryCells<UnitInventoryRow>({
      categoryNames,
      lowStockThreshold,
      formatDateTime,
      onExpandBarcode: (product, origin) => setZoom({ product, origin }),
      unitTypeOf: row => row.kind
    }),
    product: (row: UnitInventoryRow) => (
      <ProductCell
        badges={(
          <span className={`${styles.kind} ${row.kind === 'PRODUCT' ? styles.kindProduct : styles.kindExtra}`}>
            {KIND_LABEL[row.kind]}
          </span>
        )}
        product={row}
        subtitle={row.kind === 'EXTRA'
          ? (
            <Text color='gray-dark' customSize='0.75rem' title={row.ownerName ?? undefined} truncate>
              {row.ownerName ? `Complemento de ${row.ownerName}` : 'Complemento'}
            </Text>
            )
          : undefined}
        unitType={row.kind}
      />
    ),
    actions: (row: UnitInventoryRow) => {
      const href = canEdit ? editHrefOf(row) : null
      if (!href) {return null}
      const label = row.kind === 'PRODUCT' ? 'Editar producto' : 'Editar complemento'
      return (
        <div className={tableStyles.row_actions}>
          <button
            aria-label={`${label} ${row.pName}`}
            className={tableStyles.icon_action}
            title={label}
            type='button'
            onClick={() => router.push(href)}
          >
            <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconEdit' size={18} />
          </button>
        </div>
      )
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Button border='none' className={styles.backButton} onClick={() => router.back()}>
          <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconArrowLeft' size={20} />
          <Text size='md' weight={600}>Volver</Text>
        </Button>
        <div className={styles.title}>
          <Text as='h1' customSize='1.375rem' weight={700}>Existencias</Text>
          <Text as='p' color='gray-dark' customSize='0.8125rem'>
            Productos y complementos que se manejan por inventario y tienen existencias disponibles.
          </Text>
        </div>
        <div aria-live='polite' className={styles.summary}>
          <span className={styles.summaryLabel}>Total de ítems</span>
          <strong className={styles.summaryValue}>{formatCount(totalRecords)}</strong>
        </div>
      </header>

      {unreconciled.length > 0 && (
        <div className={styles.reconciliationAlert} role='alert'>
          <Text size='sm' weight={600}>
            {unreconciled.length} producto(s) con existencias que no cuadran con sus movimientos de inventario.
          </Text>
          <ul>
            {unreconciled.slice(0, RECONCILIATION_PREVIEW).map(item => (
              <li key={item.pId}>
                <Text size='sm'>
                  {item.pName ?? item.pId}: stock {item.stock}, movimientos {item.kardex} (diferencia {item.difference})
                </Text>
              </li>
            ))}
          </ul>
        </div>
      )}

      <InventoryTableCard
        busy={loading}
        progressLabel='Actualizando existencias'
        refreshing={refreshing}
        footer={!loading && rows.length === 0 && (
          <InventoryTableEmpty>
            {loadFailed
              ? (
                <>
                  <Text align='center' as='p' customSize='0.9375rem' weight={600}>No se pudieron cargar las existencias</Text>
                  <Text align='center' as='p' color='gray-dark' customSize='0.8125rem'>Revisa tu conexión e inténtalo de nuevo.</Text>
                </>
                )
              : (
                <EmptyData
                  description='Los productos y complementos con control de inventario y unidades disponibles aparecerán aquí.'
                  height={220}
                  title='No hay productos ni complementos con inventario disponible'
                  variant='empty'
                  width={220}
                />
                )}
          </InventoryTableEmpty>
        )}
      >
        <InventoryTable
          cells={cells}
          columns={COLUMNS}
          initialLoading={initialLoading}
          rowKey={unitRowKey}
          rows={rows}
        />
      </InventoryTableCard>

      {totalPages > 1 && (
        <footer className={styles.footer}>
          <span className={styles.footerNote}>
            {formatCount(totalRecords)} ítems · página {formatCount(currentPage)} de {formatCount(totalPages)}
          </span>
          <Pagination
            currentPage={currentPage}
            handleNextPage={() => changePage(currentPage + 1)}
            handleOnClick={changePage}
            handlePrevPage={() => changePage(currentPage - 1)}
            isVisableButtonLeft={currentPage > 1}
            isVisableButtonRight={currentPage < totalPages}
            isVisableButtons
            items={paginationItems}
            loading={initialLoading}
            size='sm'
          />
        </footer>
      )}

      <BarcodeZoomModal
        origin={zoom?.origin ?? null}
        product={zoom?.product ?? null}
        onClose={() => setZoom(null)}
      />
    </main>
  )
}
