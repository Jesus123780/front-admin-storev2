'use client'

import { useApolloClient } from '@apollo/client'
import {
  useFinancialPaymentMethods,
  useGetSale,
  useManageQueryParams,
  useMoveOrderOnBoard,
  useOrderBoardColumns,
  useOrdersFromStore,
  useOrderStatusTypes,
  useOrderWorkflowActions,
  usePrintSaleTicket,
  useStoreTables
} from 'npm-pkg-hook'
import { EOrderQueryParams } from 'pkg-components/stories/organisms/ModalDetailOrder/type'
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../context/AccessContext'
import type {
  DateRangeValue,
  OrderDetailsState,
  OrderRecord,
  OrdersLayout,
  OrdersPreset,
  OrdersSort
} from '../types'
import { exportOrderPdf } from '../utils/exportOrderPdf'
import {
  extractSale,
  formatOrderDate,
  normalizeStatusTypes,
  presetRange
} from '../utils/orders'
import { BoardRejectFlow, type RejectFlow } from './components/BoardRejectFlow'
import { DragOrders } from './components/DragOrders'
import { ListOrders } from './components/ListOrders'
import { ModalOrder } from './components/ModalOrder'
import { ModalQueries } from './components/ModalQueries'
import { ModalStatusTypes } from './components/ModalStatusTypes'
import {
  OrdersEmpty,
  OrdersError,
  OrdersSkeleton
} from './components/OrdersStates'
import { OrdersSummary } from './components/OrdersSummary'
import { OrdersToolbar } from './components/OrdersToolbar'
import { useBoardMoves } from './hooks/useBoardMoves'
import {
  buildOrderBoard,
  columnIdOf,
  countByColumn,
  flattenBoard,
  isReorderableColumn,
  reorderInternalColumns
} from './model/orderBoard'
import styles from './styles.module.css'

export interface OrdersViewProps {
  query?: EOrderQueryParams
}

const EMPTY_DETAIL: OrderDetailsState = {
  open: false,
  code: '',
  loading: false,
  error: null,
  order: null
}

const SEARCH_DEBOUNCE_MS = 360


export function OrdersView ({ query }: OrdersViewProps) {
  const { sendNotification } = useContext(Context)
  const apollo = useApolloClient()

  // ---------------------------------------------------------------- view state
  const [layout, setLayout] = useState<OrdersLayout>('columns')
  const [sort, setSort] = useState<OrdersSort>('newest')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  /** Filter by board column id (never by status name). */
  const [selectedColumns, setSelectedColumns] = useState<string[]>([])
  const [preset, setPreset] = useState<OrdersPreset>('today')
  const [range, setRange] = useState<DateRangeValue>(() => presetRange('today'))
  const [manualRefreshing, setManualRefreshing] = useState(false)

  const [openDateFilter, setOpenDateFilter] = useState(false)
  const [openManageStatuses, setOpenManageStatuses] = useState(false)
  const [detail, setDetail] = useState<OrderDetailsState>(EMPTY_DETAIL)
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null)

  const detailSequence = useRef(0)
  const didInitDeepLink = useRef(false)

  // ------------------------------------------------------------------ services
  const statusQuery = useOrderStatusTypes()
  const statuses = useMemo(() => normalizeStatusTypes(statusQuery.data), [statusQuery.data])
  const { handleQuery, getParams } = useManageQueryParams()
  const routeCodeParam: string | null = query === EOrderQueryParams.CODE
    ? getParams({ param: EOrderQueryParams.CODE }) || null
    : null
  const { handleGetSale } = useGetSale()
  const [handlePrintSale] = usePrintSaleTicket()
  const { moveOrder } = useMoveOrderOnBoard()
  const { reorderStatuses } = useOrderWorkflowActions()
  const { canOperation } = useAccess()
  const canMoveOrders = canOperation('moveOrderBoardStatus')
  const canReorderColumns = canOperation('updateOrderStatusPriorities')
  // Each action is gated by its own operation; the modal hides what the role cannot do.
  const canManageStatuses = canOperation('createOrderStatusType') || canOperation('saveOrderWorkflow') || canReorderColumns

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  // Apollo re-queries when the range or the debounced search change.
  // Sales of one table (snapshot on each sale); '' = every sale.
  const [tableFilter, setTableFilter] = useState('')
  // useStoreTables returns the query data ({ storeTables: [...] }), not the list.
  const [storeTablesData] = useStoreTables() as [{ storeTables?: Array<{ tableId: string, tableName: string } | null> | null } | undefined]
  const tableOptions = useMemo(() => {
    const list = storeTablesData?.storeTables
    if (!Array.isArray(list)) {return []}

    return list
      .filter((table): table is { tableId: string, tableName: string } => table !== null && table !== undefined && Boolean(table.tableId))
      .map(table => ({ tableId: String(table.tableId), tableName: String(table.tableName) }))
  }, [storeTablesData])
  const [, { orders: queriedOrders, refetch, loading, error: ordersError, networkStatus }] = useOrdersFromStore({
    fromDate: range.fromDate.toISOString(),
    toDate: range.toDate.toISOString(),
    search: debouncedSearch,
    tableId: tableFilter === '' ? null : tableFilter
  })
  const serverOrders = queriedOrders as OrderRecord[]
  const board = useOrderBoardColumns()
  // One catalog query (no polling) to name each order's payment method on cards and rows.
  const paymentMethods = useFinancialPaymentMethods(true, false)
  const paymentNames = useMemo(() => new Map((paymentMethods.data?.getFinancialPaymentMethods ?? []).map(method => [String(method.payId), method.name])),
    [paymentMethods.data])

  /** Only the latest column reorder clears the optimistic order. */
  const reorderSequence = useRef(0)
  /** Column order shown while a reorder is being saved. */
  const [columnOrder, setColumnOrder] = useState<string[] | null>(null)

  const columns = useMemo(() => {
    if (!columnOrder) { return board.columns }
    const rank = new Map(columnOrder.map((id, index) => [id, index]))
    const internal = board.columns.filter(c => rank.has(c.id)).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
    return [...internal, ...board.columns.filter(c => !rank.has(c.id))]
  }, [board.columns, columnOrder])

  const [rejectFlow, setRejectFlow] = useState<RejectFlow>(null)

  /** Writes the authoritative position into the normalized order (no full refetch). */
  const writeBoardPosition = useCallback((order: OrderRecord | undefined, columnId: string): boolean => {
    if (!order?.idStore) { return false }
    const id = apollo.cache.identify({ __typename: 'StoreOrders', idStore: order.idStore, pCodeRef: order.pCodeRef })
    if (!id) { return false }
    return apollo.cache.modify({ id, fields: { boardStatusId: () => columnId, boardColumnId: () => columnId } })
  }, [apollo])

  const { orders, pendingCodes, move: handleBoardMove } = useBoardMoves({
    columns,
    serverOrders,
    fetching: loading,
    moveOrder,
    writeBoardPosition,
    refetchOrders: refetch,
    refetchColumns: board.refetch,
    notify: (title, description, backgroundColor) => sendNotification({ title, description, backgroundColor }),
    onRequiresCancellation: (kind, saleReference) => setRejectFlow({ kind, saleReference }),
    onMoved: code => {
      // The card re-mounts in its new column: give keyboard focus back to it.
      window.requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) { return }
        document.querySelector<HTMLElement>(`[aria-label="Acciones de la orden ${CSS.escape(code)}"]`)?.focus()
      })
    }
  })

  // Unknown ids (a column removed elsewhere) are dropped from the filter.
  const activeColumnFilter = useMemo(() => selectedColumns.filter(id => columns.some(c => c.id === id)), [selectedColumns, columns])
  const model = useMemo(() => buildOrderBoard(orders, columns, statuses, { selectedColumnIds: activeColumnFilter, sort }),
    [orders, columns, statuses, activeColumnFilter, sort])
  const chipCounts = useMemo(() => countByColumn(orders, columns, statuses), [orders, columns, statuses])
  const rows = useMemo(() => flattenBoard(model), [model])
  const columnIds = useMemo(() => new Set(columns.map(c => c.id)), [columns])
  const columnOf = useCallback((order: OrderRecord) => columnIdOf(order, columnIds, statuses), [columnIds, statuses])
  const detailColumnId = useMemo(() => {
    const listed = orders.find(o => o.pCodeRef === detail.code)
    return listed ? columnOf(listed) : null
  }, [orders, detail.code, columnOf])

  const initialLoading = loading && serverOrders.length === 0 && !ordersError
  const refreshing = manualRefreshing || (loading && networkStatus !== 1)
  // With data already on screen an error does not wipe it: the view keeps it and flags it.
  const staleError = Boolean(ordersError) && serverOrders.length > 0
  const listError = ordersError && serverOrders.length === 0
    ? 'No fue posible consultar las órdenes. Verifica la conexión e intenta nuevamente.'
    : null

  // ---------------------------------------------------------------- refreshing
  const refresh = useCallback(async () => {
    const currentSearch = search.trim()
    if (currentSearch !== debouncedSearch) {
      setDebouncedSearch(currentSearch)
      return
    }
    setManualRefreshing(true)
    try {
      await Promise.all([refetch(), board.refetch()])
    } catch {
      sendNotification({ title: 'Error al actualizar', description: 'No fue posible consultar las órdenes.', backgroundColor: 'error' })
    } finally {
      setManualRefreshing(false)
    }
  }, [search, debouncedSearch, refetch, board, sendNotification])

  const applyRange = useCallback((next: DateRangeValue, nextPreset: OrdersPreset) => {
    if (next.fromDate.getTime() > next.toDate.getTime()) {
      sendNotification({ title: 'Rango inválido', description: 'La fecha inicial no puede ser posterior a la final.', backgroundColor: 'warning' })
      return
    }
    setRange(next)
    setPreset(nextPreset)
    setOpenDateFilter(false)
  }, [sendNotification])

  // -------------------------------------------------------------------- moving


  const handleReorderColumn = useCallback(async (columnId: string, toIndex: number) => {
    const internalCount = columns.filter(isReorderableColumn).length
    if (toIndex >= internalCount) {
      sendNotification({ title: 'Columna ubicada al final de las internas', description: 'CONCLUIDA, DEVUELTAS y RECHAZADA siempre van al final: son columnas financieras.', backgroundColor: 'warning' })
    }
    const next = reorderInternalColumns(columns, columnId, toIndex)
    if (!next) { return }
    const sequence = ++reorderSequence.current
    setColumnOrder(next)
    try {
      // Refetches GetOrderBoardColumns, the workflow and the status list (same order everywhere).
      await reorderStatuses(next)
    } catch (error) {
      sendNotification({ title: 'No se guardó el orden', description: error instanceof Error ? error.message : 'Intenta nuevamente.', backgroundColor: 'error' })
    } finally {
      if (sequence === reorderSequence.current) { setColumnOrder(null) }
    }
  }, [columns, reorderStatuses, sendNotification])

  // ------------------------------------------------------------------- filters
  const hasFilters = Boolean(search.trim()) || activeColumnFilter.length > 0 || preset !== 'today'
  const toggleColumn = useCallback((id: string) => {
    setSelectedColumns(previous => previous.includes(id) ? previous.filter(c => c !== id) : [...previous, id])
  }, [])
  const reset = useCallback(() => {
    setSearch('')
    setDebouncedSearch('')
    setSelectedColumns([])
    setSort('newest')
    setPreset('today')
    setRange(presetRange('today'))
  }, [])

  // -------------------------------------------------------------------- detail
  const fetchSale = useCallback(async (code: string): Promise<OrderRecord> => {
    const response: unknown = await handleGetSale(code)
    const result = extractSale(response)
    if (!result.order) { throw new Error(result.error ?? 'No encontramos la orden solicitada.') }
    return result.order
  }, [handleGetSale])

  const openSale = useCallback(async (code: string, syncUrl = true) => {
    const normalized = code.trim()
    if (!normalized) { return }
    const sequence = ++detailSequence.current
    // Keep the previous order on screen while the same one reloads (no flash).
    setDetail(previous => ({ open: true, code: normalized, loading: true, error: null, order: previous.code === normalized ? previous.order : null }))
    if (syncUrl) { handleQuery('sale', normalized) }
    try {
      const order = await fetchSale(normalized)
      if (sequence !== detailSequence.current) { return }
      setDetail({ open: true, code: normalized, loading: false, error: null, order })
    } catch (error) {
      if (sequence !== detailSequence.current) { return }
      setDetail(previous => ({ ...previous, open: true, code: normalized, loading: false, error: error instanceof Error ? error.message : 'Error consultando la orden.' }))
    }
  }, [handleQuery, fetchSale])

  const [historyOpen, setHistoryOpen] = useState(false)
  const openHistory = useCallback((code: string) => {
    setHistoryOpen(true)
    void openSale(code)
  }, [openSale])

  const closeSale = useCallback(() => {
    ++detailSequence.current
    setHistoryOpen(false)
    setDetail(previous => ({ ...previous, open: false }))
    handleQuery('sale', '')
  }, [handleQuery])

  // Keep an open detail in sync when its order changes on the board (move, refund…).
  const detailVersion = useMemo(() => {
    const order = serverOrders.find(o => o.pCodeRef === detail.code)
    return order ? `${order.boardColumnId ?? ''}|${order.settlement?.state ?? ''}|${order.settlement?.netMinor ?? ''}|${order.updatedAt ?? ''}` : null
  }, [serverOrders, detail.code])
  const lastDetailVersion = useRef<string | null>(null)
  useEffect(() => {
    if (!detail.open || detail.loading || detailVersion === null) { lastDetailVersion.current = detailVersion; return }
    if (lastDetailVersion.current !== null && lastDetailVersion.current !== detailVersion) { void openSale(detail.code, false) }
    lastDetailVersion.current = detailVersion
  }, [detailVersion, detail.open, detail.loading, detail.code, openSale])

  // Deep link (?sale=) and browser back/forward.
  useEffect(() => {
    const readCode = () => new URLSearchParams(window.location.search).get('sale')?.trim() || routeCodeParam

    if (!didInitDeepLink.current) {
      didInitDeepLink.current = true
      const code = readCode()
      if (code) { void openSale(code, false) }
    }
    const syncFromHistory = () => {
      const code = readCode()
      if (code) { void openSale(code, false) } else {
        ++detailSequence.current
        setDetail(previous => ({ ...previous, open: false }))
      }
    }
    window.addEventListener('popstate', syncFromHistory)
    return () => window.removeEventListener('popstate', syncFromHistory)
  }, [openSale, routeCodeParam])

  // ------------------------------------------------------------------- actions
  const printOrder = useCallback(async (code: string) => {
    try {
      const response = await handlePrintSale(code)
      if (!response?.success) { throw new Error(response?.message || 'No se pudo enviar la orden a la impresora.') }
      sendNotification({ title: 'Impresión enviada', description: response.message || `Orden ${code} enviada a imprimir.`, backgroundColor: 'success' })
    } catch (error) {
      sendNotification({ title: 'Error al imprimir', description: error instanceof Error ? error.message : 'No se pudo imprimir la orden.', backgroundColor: 'error' })
    }
  }, [handlePrintSale, sendNotification])

  const copyCode = useCallback(async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      sendNotification({ title: 'Código copiado', description: code, backgroundColor: 'success' })
    } catch {
      sendNotification({ title: 'No se pudo copiar', description: `Copia el código manualmente: ${code}`, backgroundColor: 'warning' })
    }
  }, [sendNotification])

  // Always the current sale: a cached snapshot could carry an outdated financial state.
  const downloadPdf = useCallback(async (code: string) => {
    if (downloadingCode) { return }
    setDownloadingCode(code)
    try {
      await exportOrderPdf(await fetchSale(code))
      sendNotification({ title: 'PDF generado', description: `Comprobante de ${code} disponible para descargar.`, backgroundColor: 'success' })
    } catch (error) {
      sendNotification({ title: 'No se pudo generar el PDF', description: error instanceof Error ? error.message : 'Intenta nuevamente.', backgroundColor: 'error' })
    } finally {
      setDownloadingCode(null)
    }
  }, [downloadingCode, fetchSale, sendNotification])

  // ---------------------------------------------------------------------- view
  const chips = columns.map(column => ({
    id: column.id,
    title: column.title,
    count: chipCounts[column.id] ?? 0,
    color: column.backgroundColor ?? null,
    financial: column.category === 'FINANCIAL'
  }))

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <p className={styles.meta}>
            <span>{formatOrderDate(range.fromDate.toISOString())} — {formatOrderDate(range.toDate.toISOString())}</span>
            <span aria-live="polite" className={styles.sync} data-state={refreshing ? 'loading' : staleError ? 'stale' : 'idle'}>
              {refreshing ? 'Actualizando…' : staleError ? 'Sin conexión: mostrando la última información' : 'Actualizado'}
            </span>
          </p>
        </header>

        <OrdersSummary metrics={model.metrics} />

        <OrdersToolbar
          search={search}
          onSearch={setSearch}
          tables={tableOptions}
          tableId={tableFilter}
          onTable={setTableFilter}
          layout={layout}
          onLayout={setLayout}
          sort={sort}
          onSort={setSort}
          preset={preset}
          onPreset={value => applyRange(presetRange(value), value)}
          onOpenDateFilter={() => setOpenDateFilter(true)}
          chips={chips}
          selectedColumns={activeColumnFilter}
          onToggleColumn={toggleColumn}
          onClearColumns={() => setSelectedColumns([])}
          totalCount={serverOrders.length}
          onRefresh={() => { void refresh() }}
          refreshing={refreshing}
          onManageStatuses={canManageStatuses ? () => setOpenManageStatuses(true) : undefined}
        />

        {initialLoading
          ? <OrdersSkeleton layout={layout} />
          : listError
            ? <OrdersError message={listError} onRetry={() => { void refresh() }} />
            : rows.length === 0 && layout === 'list'
              ? <OrdersEmpty filtered={hasFilters} onReset={reset} />
              : (
                <div className={styles.content} aria-busy={refreshing}>
                  {layout === 'columns'
                    ? (
                      <DragOrders
                        model={model}
                        allColumns={columns}
                        canMove={canMoveOrders}
                        canReorder={canReorderColumns && activeColumnFilter.length === 0}
                        paymentNames={paymentNames}
                        pendingCodes={pendingCodes}
                        onMove={(code, from, to) => { void handleBoardMove(code, from, to) }}
                        onReorderColumn={(id, index) => { void handleReorderColumn(id, index) }}
                        onOpen={code => { void openSale(code) }}
                        onHistory={openHistory}
                        onCopy={code => { void copyCode(code) }}
                        onPrint={code => { void printOrder(code) }}
                        onPdf={code => { void downloadPdf(code) }}
                        downloadingCode={downloadingCode}
                      />
                      )
                    : (
                      <ListOrders
                        orders={rows}
                        columns={columns}
                        columnOf={columnOf}
                        onOpen={code => { void openSale(code) }}
                        onHistory={openHistory}
                        onCopy={code => { void copyCode(code) }}
                        onPrint={code => { void printOrder(code) }}
                        onPdf={code => { void downloadPdf(code) }}
                        downloadingCode={downloadingCode}
                      />
                      )}
                </div>
                )}
      </div>

      <BoardRejectFlow
        flow={rejectFlow}
        onClose={() => setRejectFlow(null)}
        onRejected={() => { void refetch() }}
      />

      <ModalQueries
        open={openDateFilter}
        range={range}
        onClose={() => setOpenDateFilter(false)}
        onApply={value => applyRange(value, 'custom')}
      />

      <ModalOrder
        state={detail}
        columns={columns}
        columnId={detailColumnId}
        onClose={closeSale}
        historyOpen={historyOpen}
        onHistoryOpenChange={setHistoryOpen}
        onRetry={() => { void openSale(detail.code, false) }}
        onPrint={code => { void printOrder(code) }}
        onPdf={code => { void downloadPdf(code) }}
        downloading={downloadingCode === detail.code}
      />

      <ModalStatusTypes
        openModalStatusTypes={openManageStatuses}
        setOpenModalStatusTypes={() => setOpenManageStatuses(false)}
      />
    </main>
  )
}
