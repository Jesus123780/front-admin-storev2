import {
  type ThirdPartyStatus, useThirdParties, type UseThirdPartiesArgs
} from 'npm-pkg-hook'
import type { Table } from 'pkg-components'
import {
  type ComponentProps, useEffect, useState
} from 'react'

export type SupplierFilters = Pick<UseThirdPartiesArgs, 'paymentTerm' | 'taxFlag'>
type SupplierSort = Pick<UseThirdPartiesArgs, 'sortBy' | 'sortDirection'>

const PAGE_SIZE = 50
const DEFAULT_SORT: SupplierSort = { sortBy: 'displayName', sortDirection: 'ASC' }

export const useSuppliersList = (enabled: boolean) => {
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [filters, setFilters] = useState<SupplierFilters>({})
  const [status, setStatus] = useState<ThirdPartyStatus>('ACTIVE')
  const [sort, setSort] = useState(DEFAULT_SORT)
  const [page, setPage] = useState(1)
  const pending = search.trim() !== term

  const applySearch = (value: string) => {
    setTerm(value.trim())
    setPage(1)
  }

  useEffect(() => {
    if (!pending) {return}
    const timer = window.setTimeout(() => applySearch(search), 280)
    return () => window.clearTimeout(timer)
  }, [pending, search])

  const list = useThirdParties({
    search: term, role: 'SUPPLIER', status, ...filters, ...sort,
    limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, skip: !enabled
  })
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  const loading = list.loading || !enabled

  useEffect(() => {
    if (!loading && !list.errorMessage && page > totalPages) {setPage(totalPages)}
  }, [loading, list.errorMessage, page, totalPages])

  const onSortChange: NonNullable<ComponentProps<typeof Table>['onSortChange']> = ([descriptor]) => {
    const key = descriptor?.key
    const next: SupplierSort = key === 'docNumber' || key === 'paymentTermDays' || key === 'displayName'
      ? { sortBy: key, sortDirection: descriptor.direction === 1 ? 'DESC' : 'ASC' }
      : DEFAULT_SORT
    if (next.sortBy === sort.sortBy && next.sortDirection === sort.sortDirection) {return}
    setSort(next)
    setPage(1)
  }

  return {
    ...list, loading, pending, search, setSearch, applySearch, filters, status, onSortChange,
    rows: loading && !list.items.length ? list.previousItems : list.items,
    filtered: Boolean(term || filters.paymentTerm || filters.taxFlag),
    changeFilters: (change: SupplierFilters) => { setFilters({ ...filters, ...change }); applySearch(search) },
    changeStatus: (value: ThirdPartyStatus) => { setStatus(value); applySearch(search) },
    clear: () => { setSearch(''); applySearch(''); setFilters({}) },
    goToPage: (next: number) => {
      if (!loading && !pending && next > 0 && next <= totalPages) {setPage(next)}
    },
    pagination: { mode: 'server' as const, currentPage: page, pageSize: PAGE_SIZE, totalPages }
  }
}

export type SuppliersList = ReturnType<typeof useSuppliersList>
