'use client'

import {
  type GoodsReceipt,
  type GoodsReceiptSort,
  useGoodsReceipts,
  useGoodsReceiptsSummary,
  useThirdParties
} from 'npm-pkg-hook'
import type { TableSortChange } from 'pkg-components'
import {
  useCallback, useEffect, useMemo, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import {
  EMPTY_FILTERS,
  hasActiveFilters,
  type ReceiptFilters,
  RECEIPTS_PAGE_SIZE,
  SORTABLE_COLUMNS
} from './receipt-format'
import { readReceiptsView, writeReceiptsView } from './receipts-view-storage'

const SEARCH_DEBOUNCE_MS = 300

export type SupplierChoice = { id: string, label: string }

/**
 * Estado de la vista de recepciones. Filtros, orden y página viven aquí y no en el panel: abrir o cerrar el detalle
 * no los toca. Todo cambio de filtro u orden vuelve a la página 1; la paginación y los indicadores salen del servidor.
 * Se guardan por comercio en sessionStorage para conservarlos al ir a una factura u orden y volver; las consultas
 * esperan a restaurarlos para no pedir primero la vista sin filtros.
 */
export const useReceiptsView = ({ canQuerySuppliers, purchaseOrderId }: { canQuerySuppliers: boolean, purchaseOrderId?: string | null }) => {
  const [filters, setFilters] = useState<ReceiptFilters>(EMPTY_FILTERS)
  const [searchInput, setSearchInput] = useState('')
  const [sort, setSort] = useState<{ sort: GoodsReceiptSort, direction: 'ASC' | 'DESC' }>({ sort: 'NUMBER', direction: 'DESC' })
  const [page, setPage] = useState(1)
  const [supplier, setSupplier] = useState<SupplierChoice | null>(null)
  const [supplierQuery, setSupplierQuery] = useState('')
  const { ready, storeId } = useAccess()
  // Un enlace desde compras no hereda filtros o página del listado general.
  const storageId = purchaseOrderId && storeId ? `${storeId}:order:${purchaseOrderId}` : storeId
  const [restoredId, setRestoredId] = useState<string | null>(null)
  const restored = ready && restoredId === (storageId ?? '')

  useEffect(() => {
    if (!ready || restored) {return}
    const saved = storageId ? readReceiptsView(storageId) : null
    setFilters(saved?.filters ?? EMPTY_FILTERS)
    setSearchInput(saved?.filters.search ?? '')
    setSupplier(saved?.supplier ?? null)
    setSort(saved?.sort ?? { sort: 'NUMBER', direction: 'DESC' })
    setPage(saved?.page ?? 1)
    setRestoredId(storageId ?? '')
  }, [ready, restored, storageId])

  useEffect(() => {
    if (restored && storageId) {writeReceiptsView(storageId, { filters, supplier, sort, page })}
  }, [filters, page, restored, sort, storageId, supplier])

  // Búsqueda con espera: una consulta por pausa al escribir, no por tecla.
  useEffect(() => {
    const term = searchInput.trim()
    if (term === filters.search) {return}
    const timer = setTimeout(() => {
      setFilters(current => ({ ...current, search: term }))
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [filters.search, searchInput])

  const shared = {
    purchaseOrderId,
    thirdPartyId: filters.supplierId,
    search: filters.search,
    from: filters.from,
    to: filters.to,
    pendingInvoice: filters.pendingInvoice
  }
  const list = useGoodsReceipts({
    ...shared,
    status: filters.status,
    sort: sort.sort,
    direction: sort.direction,
    limit: RECEIPTS_PAGE_SIZE,
    offset: (page - 1) * RECEIPTS_PAGE_SIZE,
    skip: !restored
  })
  const summary = useGoodsReceiptsSummary(shared, !restored)
  const suppliers = useThirdParties({ role: 'SUPPLIER', status: null, search: supplierQuery, limit: 20, skip: !canQuerySuppliers })

  const totalPages = Math.max(1, Math.ceil(list.total / RECEIPTS_PAGE_SIZE))
  // Si un filtro o un reverso deja menos páginas, se vuelve a la última existente. Solo con una respuesta válida:
  // con error el total es 0 y Reintentar recargaría otra página.
  const answered = restored && !list.loading && !list.initialLoading && !list.errorMessage
  useEffect(() => {
    if (answered && page > totalPages) {setPage(totalPages)}
  }, [answered, page, totalPages])

  const change = useCallback((patch: Partial<ReceiptFilters>) => {
    setFilters(current => ({ ...current, ...patch }))
    setPage(1)
  }, [])

  const selectSupplier = useCallback((option: SupplierChoice | null) => {
    setSupplier(option)
    change({ supplierId: option?.id ?? null })
  }, [change])

  const clear = useCallback(() => {
    setFilters(current => ({ ...EMPTY_FILTERS, status: current.status }))
    setSearchInput('')
    setSupplier(null)
    setPage(1)
  }, [])

  const onSortChange = useCallback((next: TableSortChange[]) => {
    const first = next[0]
    const mapped = first ? SORTABLE_COLUMNS[first.id] : undefined
    const value = mapped
      ? { sort: mapped, direction: first.direction === 0 ? 'ASC' as const : 'DESC' as const }
      : { sort: 'NUMBER' as const, direction: 'DESC' as const }
    setSort(current => current.sort === value.sort && current.direction === value.direction ? current : value)
    setPage(current => current === 1 ? current : 1)
  }, [])

  const supplierOptions = useMemo<SupplierChoice[]>(() => {
    const options = suppliers.items.map(item => ({ id: item.id, label: item.name }))
    return supplier && !options.some(option => option.id === supplier.id) ? [supplier, ...options] : options
  }, [supplier, suppliers.items])

  return {
    filters,
    searchInput,
    setSearchInput,
    change,
    clear,
    filtered: hasActiveFilters(filters),
    page,
    setPage,
    totalPages,
    onSortChange,
    // Hasta restaurar la vista se muestra la carga inicial, no un «sin recepciones».
    list: restored ? list : { ...list, loading: true, initialLoading: true },
    summary: restored ? summary : { ...summary, loading: true },
    suppliers: {
      options: supplierOptions,
      loading: suppliers.loading,
      selected: supplier,
      onSearch: setSupplierQuery,
      onSelect: selectSupplier
    },
    /** La recepción vigente por id en la página cargada (refleja facturas, devoluciones y reversos). */
    findReceipt: (id: string | null): GoodsReceipt | null => id ? list.items.find(item => item.id === id) ?? null : null
  }
}
