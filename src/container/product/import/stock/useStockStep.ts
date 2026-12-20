import {
  type ProductImportDocumentInput, type ProductImportJobPayload, type ProductImportPurchaseDestination, type ProductImportQuantityMode, type ProductImportRow, type ProductImportRowFilter,
  useProductImportMutations, useProductImportRowCount, useProductImportRows
} from 'npm-pkg-hook'
import {
  useCallback, useEffect, useMemo, useState
} from 'react'

import { PAGE_SIZE, type SaveRow } from '../shared'
import {
  type EntryMode, needsInvoice, type StateFilter, sumAmounts
} from './model'

/** Cambio que se puede aplicar a varias filas a la vez. */
export interface ScopePatch {
  stockMode?: EntryMode, quantityMode?: ProductImportQuantityMode, taxCode?: string
  /** D-01: impuesto de la línea de compra y destinación (solo afectan filas que entran como compra). */
  purchaseTaxCode?: string, purchaseDestination?: ProductImportPurchaseDestination
}

/** Acción masiva que espera confirmación: dice a cuántos productos afecta y qué hace. */
export interface BulkRequest { label: string, effect: string, rows: number, patch: ScopePatch }

export interface InvoiceGroup {
  key: string
  supplierId: string | null
  supplierName: string | null
  rowIds: string[]
  /** Importe de las unidades que entran (costo × unidades del servidor); null si alguna fila no lo trae. */
  amount: string | null
}

/** Máximo de filas que acepta una llamada de cambios por fila (MAX_PATCHES_PER_CALL del servidor). */
export const MAX_SELECTION = 500
/** Filas de compra sin factura que se leen para armar los grupos por proveedor (MAX_PAGE_SIZE del servidor). */
const INVOICE_SCAN = 200
// La factura que falta deja la fila «por decidir»; con otro error además, queda bloqueada. Se leen ambas.
const INVOICE_PENDING: ProductImportRowFilter = { stockMode: 'PURCHASE', state: 'NEEDS_DECISION' }
const INVOICE_BLOCKED: ProductImportRowFilter = { stockMode: 'PURCHASE', state: 'BLOCKED' }
const SEARCH_DELAY_MS = 300

const useDebounced = (value: string, delay: number): string => {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [delay, value])
  return debounced
}

/** Agrupa por proveedor las compras que aún no tienen factura. */
const groupInvoices = (rows: readonly ProductImportRow[]): InvoiceGroup[] => {
  const groups = new Map<string, { group: InvoiceGroup, amounts: Array<string | null> }>()
  for (const row of rows) {
    if (row.action === 'SKIP' || row.documentKey || !needsInvoice(row)) {continue}
    const key = row.supplierId ?? `name:${row.supplier ?? ''}`
    const entry = groups.get(key) ?? { group: { key, supplierId: row.supplierId, supplierName: row.supplier, rowIds: [], amount: null }, amounts: [] }
    entry.group.rowIds.push(row.id)
    entry.amounts.push(row.profit?.investment ?? null)
    groups.set(key, entry)
  }
  return [...groups.values()].map(({ group, amounts }) => ({ ...group, amount: sumAmounts(amounts) }))
}

/** Estado y operaciones del paso 4. La tabla pide al servidor una página a la vez; nada se recalcula en el cliente. */
export const useStockStep = (jobId: string | null, skippedRows = 0) => {
  const mutations = useProductImportMutations()
  const [query, setQuery] = useState('')
  const [supplier, setSupplier] = useState('')
  const [category, setCategory] = useState('')
  const [stateFilter, setStateFilter] = useState<StateFilter>('ALL')
  const [page, setPage] = useState(0)
  const [selection, setSelection] = useState<ReadonlyMap<string, ProductImportRow>>(new Map())
  const [request, setRequest] = useState<BulkRequest | null>(null)
  const [feedback, setFeedback] = useState('')
  const [failure, setFailure] = useState('')
  const search = useDebounced(query.trim(), SEARCH_DELAY_MS)

  const filter = useMemo<ProductImportRowFilter>(() => ({
    ...(stateFilter !== 'ALL' ? { state: stateFilter } : {}),
    ...(supplier ? { supplier } : {}),
    ...(category ? { category } : {}),
    ...(search ? { search } : {})
  }), [category, search, stateFilter, supplier])
  const narrowed = Object.keys(filter).length > 0
  const list = useProductImportRows(jobId, filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  useEffect(() => {
    if (!list.loading && !list.errorMessage && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [list.loading, list.errorMessage, page, totalPages])
  // Una página nueva vuelve a empezar la búsqueda desde el principio.
  useEffect(() => { setPage(0) }, [search])

  // Cuántas filas del alcance tiene cada forma de entrada: tres conteos, sin traer filas.
  const none = useProductImportRowCount(jobId, useMemo(() => ({ ...filter, stockMode: 'NONE' as const }), [filter]))
  const opening = useProductImportRowCount(jobId, useMemo(() => ({ ...filter, stockMode: 'OPENING' as const }), [filter]))
  const purchase = useProductImportRowCount(jobId, useMemo(() => ({ ...filter, stockMode: 'PURCHASE' as const }), [filter]))
  // Sin filtro, las omitidas (forma NONE) se descuentan: no entran en ninguna forma de entrada. Con filtro no hay conteo de omitidas.
  const omitted = narrowed ? 0 : skippedRows
  const modeCounts: Readonly<Record<EntryMode, number | null>> = { NONE: none.total === null ? null : Math.max(0, none.total - omitted), OPENING: opening.total, PURCHASE: purchase.total }

  const invoicePending = useProductImportRows(jobId, INVOICE_PENDING, { limit: INVOICE_SCAN, offset: 0 })
  const invoiceBlocked = useProductImportRows(jobId, INVOICE_BLOCKED, { limit: INVOICE_SCAN, offset: 0 })
  const invoiceGroups = useMemo(() => groupInvoices([...invoicePending.items, ...invoiceBlocked.items]), [invoiceBlocked.items, invoicePending.items])
  const invoiceScanPartial = invoicePending.total > invoicePending.items.length || invoiceBlocked.total > invoiceBlocked.items.length

  // La selección sobrevive a filtros y páginas; se refresca con los datos que trae cada página.
  useEffect(() => {
    setSelection(current => {
      if (current.size === 0) {return current}
      let changed = false
      const next = new Map(current)
      for (const row of list.items) {
        if (next.has(row.id) && next.get(row.id) !== row) { next.set(row.id, row); changed = true }
      }
      return changed ? next : current
    })
  }, [list.items])

  const report = useCallback((result: ProductImportJobPayload, done: string): boolean => {
    setFeedback(result.success ? done : '')
    setFailure(result.success ? '' : result.message || 'No se pudo guardar el cambio. Inténtalo de nuevo.')
    return result.success
  }, [])

  const saveRow: SaveRow = async patch => jobId ? report(await mutations.updateProductImportRows(jobId, [patch]), 'Cambio guardado.') : false

  const scopeRows = selection.size > 0 ? selection.size : Math.max(0, list.total - omitted)
  const ask = (label: string, effect: string, patch: ScopePatch) => { setRequest({ label, effect, rows: scopeRows, patch }) }

  const apply = async () => {
    if (!jobId || !request) {return}
    const { label, patch, rows } = request
    setRequest(null)
    const ids = [...selection.keys()]
    const result = ids.length > 0
      ? await mutations.updateProductImportRows(jobId, ids.map(id => ({ id, ...patch })))
      : await mutations.bulkUpdateProductImportRows(jobId, { ...patch, filter })
    if (report(result, `«${label}» se aplicó a ${rows === 1 ? '1 producto' : `${rows} productos`}.`) && ids.length > 0) {setSelection(new Map())}
  }

  const toggleRow = (row: ProductImportRow, checked: boolean) => {
    setSelection(current => {
      const next = new Map(current)
      if (checked && next.size < MAX_SELECTION) {next.set(row.id, row)} else if (!checked) {next.delete(row.id)}
      return next
    })
    setRequest(null)
  }
  const togglePage = (checked: boolean) => {
    setSelection(current => {
      const next = new Map(current)
      for (const row of list.items) {
        if (row.action === 'SKIP') {continue}
        if (checked && next.size < MAX_SELECTION) {next.set(row.id, row)} else if (!checked) {next.delete(row.id)}
      }
      return next
    })
    setRequest(null)
  }
  const clearSelection = () => { setSelection(new Map()); setRequest(null) }

  const assignInvoice = async (group: InvoiceGroup, documentKey: string) => {
    if (!jobId) {return}
    // Con nombre de proveedor el cambio cubre todas sus compras, no solo las filas leídas.
    const result = group.supplierName
      ? await mutations.bulkUpdateProductImportRows(jobId, { filter: { supplier: group.supplierName, stockMode: 'PURCHASE' }, documentKey })
      : await mutations.updateProductImportRows(jobId, group.rowIds.map(id => ({ id, documentKey })))
    report(result, 'Factura asociada a los productos de este proveedor.')
  }
  const saveInvoice = async (group: InvoiceGroup, document: ProductImportDocumentInput, documents: ProductImportDocumentInput[]) => {
    if (!jobId) {return}
    const saved = await mutations.setProductImportDocuments(jobId, [...documents.filter(item => item.key !== document.key), document])
    if (report(saved, '')) {await assignInvoice(group, document.key)}
  }

  /** Cambia un filtro: vuelve a la primera página y descarta una confirmación abierta. */
  const changeFilter = (apply: () => void) => { apply(); setPage(0); setRequest(null) }

  return {
    mutations, saving: mutations.saving,
    query, setQuery: (value: string) => { setQuery(value); setRequest(null) },
    supplier, setSupplier: (value: string) => changeFilter(() => setSupplier(value)),
    category, setCategory: (value: string) => changeFilter(() => setCategory(value)),
    stateFilter, setStateFilter: (value: StateFilter) => changeFilter(() => setStateFilter(value)),
    clearFilters: () => changeFilter(() => { setSupplier(''); setCategory(''); setStateFilter('ALL'); setQuery('') }),
    filter, narrowed, page, setPage, list, modeCounts,
    invoiceGroups, invoiceScanPartial, invoiceLoading: invoicePending.loading || invoiceBlocked.loading,
    selection, toggleRow, togglePage, clearSelection, scopeRows,
    request, ask, apply: () => { void apply() }, cancel: () => setRequest(null),
    feedback, failure, saveRow, assignInvoice, saveInvoice
  }
}

export type StockStepState = ReturnType<typeof useStockStep>
