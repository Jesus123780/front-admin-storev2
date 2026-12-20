'use client'

import { type ClientSort,useGetClients } from 'npm-pkg-hook'
import { useDebouncedValue } from 'pkg-components'
import {
 useEffect, useMemo, useState 
} from 'react'

import {
 CLIENT_PAGE_SIZE, type ClientDateFilter, type ClientDateRange, isValidClientDateRange, resolveClientDateRange, toDateBoundaries 
} from './filters'
import type { ClientRouteStatus } from './route'
import type { ClientNotify } from './types'

export const SEARCH_DEBOUNCE_MS = 300

interface UseClientsListOptions {
  status: ClientRouteStatus
  sendNotification: ClientNotify
}

interface PageState { key: string, page: number }

/**
 * Estado del listado de clientes por estado: búsqueda con debounce, orden, fecha y paginación.
 * Todo se resuelve en backend. La página vuelve a 1 cuando cambia cualquier filtro
 * (sin efectos extra: no hay peticiones duplicadas).
 */
export const useClientsList = ({ status, sendNotification }: UseClientsListOptions) => {
  const [searchInput, setSearchInput] = useState('')
  const [sort, setSort] = useState<ClientSort>('newest')
  const [dateFilter, setDateFilter] = useState<ClientDateFilter>('all')
  const [customRange, setCustomRange] = useState<ClientDateRange | null>(null)
  const [pageState, setPageState] = useState<PageState>({ key: '', page: 1 })
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)

  const normalizedSearch = searchInput.replace(/\s+/g, ' ').trim()
  const search = useDebouncedValue(normalizedSearch, SEARCH_DEBOUNCE_MS)

  const filterKey = JSON.stringify({ status, search, sort, dateFilter, customRange })
  const page = pageState.key === filterKey ? pageState.page : 1

  const range = useMemo(() => {
    const resolved = resolveClientDateRange(dateFilter, customRange)
    if (dateFilter === 'custom' && !isValidClientDateRange(resolved)) {return null}
    return resolved
  }, [dateFilter, customRange])

  const boundaries = range ? toDateBoundaries(range) : null

  const [clients, listState] = useGetClients({
    status,
    sort,
    search,
    fromDate: boundaries?.fromDate,
    toDate: boundaries?.toDate,
    max: CLIENT_PAGE_SIZE,
    page,
    withCounts: true,
    sendNotification
  })

  const { loading, pagination } = listState

  // Marca de última actualización: solo cuando llega una respuesta real del backend.
  useEffect(() => {
    if (!loading && pagination) {setUpdatedAt(new Date())}
  }, [loading, pagination])

  const goToPage = (next: number) => {
    const last = pagination?.totalPages ?? 1
    if (next < 1 || next > last) {return}
    setPageState({ key: filterKey, page: next })
  }

  const clearFilters = () => {
    setSearchInput('')
    setSort('newest')
    setDateFilter('all')
    setCustomRange(null)
  }

  // Se basa en lo escrito (no en el valor con debounce) para mostrar «sin resultados» de inmediato.
  const hasActiveFilters = searchInput.trim() !== '' || sort !== 'newest' || dateFilter !== 'all'

  return {
    clients,
    listState,
    counts: listState.counts,
    loading,
    refreshing: listState.buttonLoading && !loading,
    /** Búsqueda en curso: debounce pendiente o consulta con término activo. */
    searching: normalizedSearch !== search || (search !== '' && (loading || listState.buttonLoading)),
    error: listState.error ?? null,
    updatedAt,
    page: pagination?.currentPage ?? page,
    totalPages: pagination?.totalPages ?? 1,
    totalRecords: pagination?.totalRecords ?? 0,
    filters: {
      searchInput,
      /** Término ya aplicado a la consulta (tras debounce). */
      appliedSearch: search,
      sort,
      dateFilter,
      customRange,
      hasActiveFilters,
      dateRangeInvalid: dateFilter === 'custom' && !range
    },
    actions: {
      setSearchInput,
      setSort,
      setDateFilter: (value: ClientDateFilter) => setDateFilter(value),
      setCustomRange,
      /** Aplica un rango elegido en el selector de fechas. */
      setDateRange: (next: ClientDateRange) => {
        setCustomRange(next)
        setDateFilter('custom')
      },
      clearFilters,
      goToPage,
      refresh: () => { void listState.refetch() }
    }
  }
}
