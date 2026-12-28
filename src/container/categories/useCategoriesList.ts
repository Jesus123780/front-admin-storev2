import { type CategorySort, usePaginatedCategories } from 'npm-pkg-hook'
import {
 useCallback, useEffect, useState 
} from 'react'

import {
 type Category, isForbidden, STATUS_STATE, type StatusFilter 
} from './model'

const PAGE_SIZE = 20
const SEARCH_DELAY = 320

/** Estado del listado: búsqueda, pestaña, orden y página. Filtrar, ordenar y contar lo hace el servidor. */
export const useCategoriesList = (defaultStatus: StatusFilter, enabled: boolean) => {
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [status, setStatus] = useState<StatusFilter>(defaultStatus)
  const [sort, setSort] = useState<CategorySort[]>([])
  const [refreshing, setRefreshing] = useState(false)

  const {
    categories, error, goToPage, loading, page, pagination, previous, refetch, stateCounts
  } = usePaginatedCategories({ search: term, pState: STATUS_STATE[status], sort, pageSize: PAGE_SIZE, enabled })

  const pending = search.trim() !== term
  const totalPages = Math.max(1, pagination.totalPages)
  const settled = !loading && !error

  const applySearch = useCallback((value: string) => {
    setSearch(value)
    setTerm(value.trim())
    goToPage(1)
  }, [goToPage])

  useEffect(() => {
    if (!pending) {return undefined}
    const timer = window.setTimeout(() => { setTerm(search.trim()); goToPage(1) }, SEARCH_DELAY)
    return () => window.clearTimeout(timer)
  }, [goToPage, pending, search])

  // Al archivar o restaurar la última de la página, esa página deja de existir.
  useEffect(() => {
    if (settled && page > totalPages) {goToPage(totalPages)}
  }, [goToPage, page, settled, totalPages])

  // Mientras llega la respuesta quedan las filas anteriores; con error no, porque son de otro filtro.
  const earlier = loading && !error ? previous : null
  const forbidden = !enabled || isForbidden(error?.graphQLErrors)
  // Sin permiso tampoco se muestra lo que haya quedado en caché.
  const rows = (forbidden ? [] : earlier?.data ?? categories) as Category[]

  return {
    applySearch,
    changeSort: useCallback((next: CategorySort[]) => { setSort(next); goToPage(1) }, [goToPage]),
    changeStatus: (next: StatusFilter) => {
      setStatus(next)
      setTerm(search.trim())
      goToPage(1)
    },
    counts: stateCounts,
    /** Se está pidiendo algo: las filas visibles pueden no corresponder todavía. */
    busy: loading || pending || refreshing,
    failed: error !== undefined && !loading,
    forbidden,
    goToPage,
    page,
    pageSize: PAGE_SIZE,
    refresh: async (): Promise<boolean> => {
      setRefreshing(true)
      try {
        await refetch()
        return true
      } catch {
        return false
      } finally {
        setRefreshing(false)
      }
    },
    rows,
    search,
    searching: pending || (loading && term !== ''),
    setSearch,
    sort,
    status,
    term,
    total: (earlier?.pagination ?? pagination).totalRecords,
    totalPages: earlier ? Math.max(1, earlier.pagination.totalPages) : totalPages
  }
}

export type CategoriesList = ReturnType<typeof useCategoriesList>
