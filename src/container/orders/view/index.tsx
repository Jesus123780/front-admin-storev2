'use client'

import { useApolloClient } from '@apollo/client'
import { useSearchParams } from 'next/navigation'
import {
 type OrderBoardSortMode, SALES_LIST_PAGE, useFinancialPaymentMethods, useGetSale, useManageQueryParams, useMoveOrderOnBoard, useOrderBoardColumns, useOrdersFromStore, useOrderStatusTypes, useOrderWorkflowActions, usePrintSaleTicket, useRefreshOnSales,useSetOrderBoardColumnSort, useStoreTables 
} from 'npm-pkg-hook'
import type { ReportDatePresetKey } from 'pkg-components'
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
import { noticeLink } from '../../../utils/routes/noticeLinks'

import { useAccess } from '../../../context/AccessContext'
import {
  OrderNoticesProvider, SendNoticeModal, UndoNoticeBar, useOrderNotices
} from '../notifications'
import { useOrderReceiptPdf } from '../report/useOrderReceiptPdf'
import type {
  DateRangeValue,
  OrderRecord,
  OrdersLayout,
  OrdersSort
} from '../types'
import {
  extractSale,
  formatOrderDate,
  normalizeStatusTypes,
  pickerToRange,
  presetRange,
  rangeToPickerDates
} from '../utils/orders'
import { BoardRejectFlow, type RejectFlow } from './components/BoardRejectFlow'
import { DragOrders } from './components/DragOrders'
import { ListOrders } from './components/ListOrders'
import { ModalOrder } from './components/ModalOrder'
import { ModalStatusTypes } from './components/ModalStatusTypes'
import {
  OrdersEmpty,
  OrdersError,
  OrdersSkeleton
} from './components/OrdersStates'
import { OrdersSummary } from './components/OrdersSummary'
import { OrdersToolbar } from './components/OrdersToolbar'
import type { EditorTab } from './components/OrderWorkflowEditor'
import { type BoardPosition, useBoardMoves } from './hooks/useBoardMoves'
import { useSaleDetail } from './hooks/useSaleDetail'
import { useSaleParamSync } from './hooks/useSaleParamSync'
import {
  buildOrderBoard,
  columnIdOf,
  flattenBoard,
  isColumnShown,
  isReorderableColumn,
  metricsFromCounts,
  reorderInternalColumns,
  serverSortOf,
  UNCLASSIFIED_COLUMN_ID
} from './model/orderBoard'
import styles from './styles.module.css'

export interface OrdersViewProps {
  query?: EOrderQueryParams
}

const SEARCH_DEBOUNCE_MS = 360
/** Cards per board column page and rows per list page (server pages, see getSalesStoreBoard). */
const BOARD_PAGE_SIZE = 20
const LIST_PAGE_SIZE = 25


export function OrdersView ({ query }: OrdersViewProps) {
  const { sendNotification } = useContext(Context)
  const apollo = useApolloClient()

  // ---------------------------------------------------------------- view state
  const [layout, setLayout] = useState<OrdersLayout>('columns')
  const [sort, setSort] = useState<OrdersSort>('manual')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  /** Filter by board column id (never by status name). */
  const [selectedColumns, setSelectedColumns] = useState<string[]>([])
  const [preset, setPreset] = useState<ReportDatePresetKey>('today')
  const [range, setRange] = useState<DateRangeValue>(() => presetRange('today'))
  const [manualRefreshing, setManualRefreshing] = useState(false)

  const [manageTab, setManageTab] = useState<EditorTab | null>(null)
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null)

  const didInitDeepLink = useRef(false)

  // ------------------------------------------------------------------ services
  const statusQuery = useOrderStatusTypes()
  const statuses = useMemo(() => normalizeStatusTypes(statusQuery.data), [statusQuery.data])
  const { handleQuery, getParams } = useManageQueryParams()
  const searchParams = useSearchParams()
  const routeCodeParam: string | null = query === EOrderQueryParams.CODE
    ? getParams({ param: EOrderQueryParams.CODE }) || null
    : null
  const { handleGetSale } = useGetSale()
  const fetchSale = useCallback(async (code: string): Promise<OrderRecord> => {
    const response: unknown = await handleGetSale(code)
    const result = extractSale(response)
    if (!result.order) { throw new Error(result.error ?? 'No encontramos la orden solicitada.') }
    return result.order
  }, [handleGetSale])

  const syncSaleQuery = useCallback((code: string) => { handleQuery('sale', code) }, [handleQuery])
  const {
    detail, historyOpen, openSale, openHistory, changeHistoryOpen, hideSale, closeSale
  } = useSaleDetail({ fetchSale, syncQuery: syncSaleQuery })
  const [handlePrintSale] = usePrintSaleTicket()
  // Mismo PDF que el detalle de la orden (informe completo de la venta).
  const { download: downloadOrderReport } = useOrderReceiptPdf()
  const { moveOrder } = useMoveOrderOnBoard()
  const { reorderStatuses } = useOrderWorkflowActions()
  const { canOperation, storeId } = useAccess()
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
  const board = useOrderBoardColumns()
  const { setColumnSort } = useSetOrderBoardColumnSort()
  const canSortColumns = canOperation('setOrderBoardColumnSort')
  const [savingSortColumnId, setSavingSortColumnId] = useState<string | null>(null)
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

  // Unknown ids (a column removed elsewhere) are dropped from the filter.
  const activeColumnFilter = useMemo(() => selectedColumns.filter(id => columns.some(c => c.id === id)), [selectedColumns, columns])
  /**
   * Columns whose pages the board asks for: the visible ones and, without a column filter, the
   * orders whose status is no longer a column. The list pages over the filter (empty = all).
   */
  const pagedColumnIds = useMemo(() => {
    if (layout === 'list') { return activeColumnFilter }
    const visible = (activeColumnFilter.length ? columns.filter(c => activeColumnFilter.includes(c.id)) : columns).map(c => c.id)
    return activeColumnFilter.length ? visible : [...visible, UNCLASSIFIED_COLUMN_ID]
  }, [layout, columns, activeColumnFilter])
  const [, {
    orders: queriedOrders, refetch, loading, error: ordersError, networkStatus,
    counts: serverCounts, unclassified: serverUnclassified, pageInfo, setPage
  }] = useOrdersFromStore({
    fromDate: range.fromDate.toISOString(),
    toDate: range.toDate.toISOString(),
    search: debouncedSearch,
    tableId: tableFilter === '' ? null : tableFilter,
    sort: serverSortOf(sort),
    layout,
    columnIds: pagedColumnIds,
    pageSize: layout === 'list' ? LIST_PAGE_SIZE : BOARD_PAGE_SIZE
  })
  const serverOrders = queriedOrders as OrderRecord[]

  const noticeCodes = useMemo(() => serverOrders.map(order => order.pCodeRef), [serverOrders])
  const notices = useOrderNotices(noticeCodes)

  const [rejectFlow, setRejectFlow] = useState<RejectFlow>(null)

  // New sales, refunds and cancellations (from any session) move cards and counters: reload the
  // visible pages once the backend confirms the commit (RxJS bus -> cashManagementChanged, SALES).
  useRefreshOnSales(storeId, true, () => refetch())

  /** Writes the authoritative position into the normalized order (no full refetch). */
  const writeBoardPosition = useCallback((order: OrderRecord | undefined, columnId: string): boolean => {
    if (!order?.idStore) { return false }
    const id = apollo.cache.identify({ __typename: 'StoreOrders', idStore: order.idStore, pCodeRef: order.pCodeRef })
    if (!id) { return false }
    return apollo.cache.modify({ id, fields: { boardStatusId: () => columnId, boardColumnId: () => columnId } })
  }, [apollo])

  const { orders, pendingCodes, lastMoved, move: handleBoardMove } = useBoardMoves({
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
      notices.trackMove(code)
      // The card re-mounts in its new column: give keyboard focus back to it.
      window.requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) { return }
        document.querySelector<HTMLElement>(`[aria-label="Acciones de la orden ${CSS.escape(code)}"]`)?.focus()
      })
    }
  })

  /** Stage card order (store setting): saved, then columns and cards reloaded in the new order. */
  const changeColumnSort = useCallback(async (columnId: string, mode: OrderBoardSortMode) => {
    setSavingSortColumnId(columnId)
    try {
      let message: string
      try {
        message = await setColumnSort(columnId, mode)
      } catch (error) {
        sendNotification({ title: 'No se guardó el orden', description: error instanceof Error ? error.message : 'Intenta nuevamente.', backgroundColor: 'error' })
        return
      }
      // Saved: a failed reload must not say otherwise.
      try {
        await Promise.all([board.refetch(), refetch()])
        sendNotification({ title: 'Orden de la etapa', description: message, backgroundColor: 'success' })
      } catch {
        sendNotification({ title: 'Orden de la etapa', description: `${message} No se pudo recargar el tablero: actualiza la página para verlo.`, backgroundColor: 'warning' })
      }
    } finally {
      setSavingSortColumnId(null)
    }
  }, [setColumnSort, board, refetch, sendNotification])

  /**
   * Board drop. Reordering inside a column only means something in «Orden de cada etapa»: in another
   * view the neighbours follow that view's order (not a valid position), so the drop only switches the
   * view and nothing is saved. A column change keeps its drop position only in that order (otherwise by date).
   */
  const moveOnBoard = useCallback((code: string, from: string, to: string, position?: BoardPosition) => {
    if (from === to && sort !== 'manual') {
      setSort('manual')
      sendNotification({ title: 'Orden de cada etapa', description: 'El tablero ahora muestra el orden de cada etapa. No se cambió la posición: arrastra de nuevo para organizarla.', backgroundColor: 'warning' })
      return
    }
    void handleBoardMove(code, from, to, sort === 'manual' ? position : undefined)
  }, [sort, handleBoardMove, sendNotification])

  const model = useMemo(() => buildOrderBoard(orders, columns, statuses, { selectedColumnIds: activeColumnFilter, sort }),
    [orders, columns, statuses, activeColumnFilter, sort])
  // Counters are the server totals of the filters (every sale), never the rows of the loaded pages.
  const chipCounts = useMemo(() => Object.fromEntries(columns.map(c => [c.id, serverCounts[c.id]?.count ?? 0])) as Record<string, number>,
    [columns, serverCounts])
  const shownColumn = useCallback((id: string) => isColumnShown(id, chipCounts[id] ?? 0, activeColumnFilter),
    [chipCounts, activeColumnFilter])
  const metrics = useMemo(() => metricsFromCounts(columns, serverCounts, serverUnclassified, activeColumnFilter),
    [columns, serverCounts, serverUnclassified, activeColumnFilter])
  const totalOrders = useMemo(() => metricsFromCounts(columns, serverCounts, serverUnclassified).total,
    [columns, serverCounts, serverUnclassified])
  const rows = useMemo(() => flattenBoard(model), [model])
  const boardModel = useMemo(() => ({ ...model, columns: model.columns.filter(column => shownColumn(column.id)) }), [model, shownColumn])
  const columnIds = useMemo(() => new Set(columns.map(c => c.id)), [columns])
  const columnOf = useCallback((order: OrderRecord) => columnIdOf(order, columnIds, statuses), [columnIds, statuses])
  const detailColumnId = useMemo(() => {
    const listed = orders.find(o => o.pCodeRef === detail.code)
    return listed ? columnOf(listed) : null
  }, [orders, detail.code, columnOf])

  const initialLoading = loading && serverOrders.length === 0 && !ordersError
  /** Search typed but not applied yet (debounce), or its query in flight. */
  const searching = search.trim() !== debouncedSearch || (loading && debouncedSearch !== '')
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

  const applyRange = useCallback((next: DateRangeValue, nextPreset: ReportDatePresetKey) => {
    if (next.fromDate.getTime() > next.toDate.getTime()) {
      sendNotification({ title: 'Rango inválido', description: 'La fecha inicial no puede ser posterior a la final.', backgroundColor: 'warning' })
      return
    }
    setRange(next)
    setPreset(nextPreset)
  }, [sendNotification])

  // -------------------------------------------------------------------- moving


  const handleReorderColumn = useCallback(async (columnId: string, toIndex: number) => {
    const internalCount = columns.filter(isReorderableColumn).length
    if (toIndex >= internalCount) {
      sendNotification({ title: 'Etapa ubicada al final', description: 'Las etapas solo se ordenan entre sí; la situación financiera tiene su propio panel.', backgroundColor: 'warning' })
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
  const period = useMemo(() => ({ ...rangeToPickerDates(range), preset }), [range, preset])
  const hasFilters = Boolean(search.trim()) || activeColumnFilter.length > 0 || preset !== 'today'
  const toggleColumn = useCallback((id: string) => {
    setSelectedColumns(previous => previous.includes(id) ? previous.filter(c => c !== id) : [...previous, id])
  }, [])
  const reset = useCallback(() => {
    setSearch('')
    setDebouncedSearch('')
    setSelectedColumns([])
    setSort('manual')
    setPreset('today')
    setRange(presetRange('today'))
  }, [])

  // -------------------------------------------------------------------- detail
  // Keep an open detail in sync when its order changes on the board (move, refund…).
  const detailVersion = useMemo(() => {
    const order = serverOrders.find(o => o.pCodeRef === detail.code)
    return order ? `${order.boardColumnId ?? ''}|${order.settlement?.state ?? ''}|${order.settlement?.netMinor ?? ''}|${order.updatedAt ?? ''}` : null
  }, [serverOrders, detail.code])
  const lastDetailVersion = useRef<string | null>(null)
  useEffect(() => {
    if (!detail.open || detail.loading || detailVersion === null) { lastDetailVersion.current = detailVersion; return }
    if (lastDetailVersion.current !== null && lastDetailVersion.current !== detailVersion) { void openSale(detail.code, false, 'keep') }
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
      if (code) { void openSale(code, false) } else { hideSale() }
    }
    window.addEventListener('popstate', syncFromHistory)
    return () => window.removeEventListener('popstate', syncFromHistory)
  }, [openSale, hideSale, routeCodeParam])

  // In-app navigation to ?sale= while the board is open (e.g. "Ver venta" from a WhatsApp notice).
  const saleParam = searchParams?.get('sale')?.trim() || null
  useSaleParamSync(saleParam, detail.code, detail.open, openSale)

  // ------------------------------------------------------------------- actions
  const printOrder = useCallback(async (code: string) => {
    try {
      const response = await handlePrintSale(code)
      if (!response?.success) { throw new Error(response?.message || 'No se pudo enviar la orden a la impresora.') }
      sendNotification({ title: 'Impresión enviada', description: response.message || `Orden ${code} enviada a imprimir.`, backgroundColor: 'success' })
    } catch (error) {
      sendNotification({ title: 'Error al imprimir', description: error instanceof Error ? error.message : 'No se pudo imprimir la orden.', link: noticeLink.printers, backgroundColor: 'error' })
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

  // El informe consulta la venta actual: una copia en caché podría traer un estado financiero viejo.
  // Ref síncrono: dos clics en el mismo frame leen el mismo estado del closure y pasarían ambos.
  const downloadLock = useRef(false)
  const downloadPdf = useCallback(async (code: string) => {
    if (downloadLock.current) { return }
    downloadLock.current = true
    setDownloadingCode(code)
    try {
      if (!(await downloadOrderReport(code))) { return }
      sendNotification({ title: 'PDF descargado', description: `Detalle completo de la venta #${code} guardado en tu dispositivo.`, backgroundColor: 'success' })
    } catch (error) {
      sendNotification({ title: 'Comprobante no disponible', description: error instanceof Error ? error.message : 'No fue posible generar el PDF.', backgroundColor: 'error' })
    } finally {
      downloadLock.current = false
      setDownloadingCode(null)
    }
  }, [downloadOrderReport, sendNotification])

  // ---------------------------------------------------------------------- view
  const chips = columns.filter(column => shownColumn(column.id)).map(column => ({
    id: column.id,
    title: column.title,
    count: chipCounts[column.id] ?? 0,
    color: column.backgroundColor ?? null,
    financial: column.category === 'FINANCIAL'
  }))

  return (
    <OrderNoticesProvider value={notices}>
    <main className={styles.page}>
      <div className={styles.container}>
        {/* Wide: period line, then the summary (the wrapper adds no box). Phone: one line, summary first and the sync state as a dot. */}
        <div className={styles.overview}>
          <header className={styles.header}>
            <p className={styles.meta}>
              <span className={styles.range}>{formatOrderDate(range.fromDate.toISOString())} — {formatOrderDate(range.toDate.toISOString())}</span>
              <span aria-live="polite" className={styles.sync} data-state={refreshing ? 'loading' : staleError ? 'stale' : 'idle'}>
                <span className={styles.syncText}>{refreshing ? 'Actualizando…' : staleError ? 'Sin conexión: mostrando la última información' : 'Actualizado'}</span>
              </span>
            </p>
          </header>

          <OrdersSummary metrics={metrics} />
        </div>

        <OrdersToolbar
          search={search}
          onSearch={setSearch}
          searching={searching}
          tables={tableOptions}
          tableId={tableFilter}
          onTable={setTableFilter}
          layout={layout}
          onLayout={setLayout}
          sort={sort}
          onSort={setSort}
          period={period}
          onPeriod={value => applyRange(pickerToRange(value.preset, value.startDate, value.endDate), value.preset)}
          chips={chips}
          selectedColumns={activeColumnFilter}
          onToggleColumn={toggleColumn}
          onClearColumns={() => setSelectedColumns([])}
          totalCount={totalOrders}
          onRefresh={() => { void refresh() }}
          refreshing={refreshing}
          onManageStatuses={canManageStatuses ? () => setManageTab('statuses') : undefined}
        />

        {initialLoading
          ? <OrdersSkeleton layout={layout} />
          : listError
            ? <OrdersError message={listError} onRetry={() => { void refresh() }} />
            : rows.length === 0 && (layout === 'list' || (debouncedSearch !== '' && !searching))
              ? <OrdersEmpty filtered={hasFilters} onReset={reset} />
              : (
                <div className={styles.content} aria-busy={refreshing}>
                  {layout === 'columns'
                    ? (
                      <DragOrders
                        model={boardModel}
                        allColumns={columns}
                        canMove={canMoveOrders}
                        canReorder={canReorderColumns && activeColumnFilter.length === 0}
                        paymentNames={paymentNames}
                        pendingCodes={pendingCodes}
                        lastMoved={lastMoved}
                        onMove={moveOnBoard}
                        onReorderColumn={(id, index) => { void handleReorderColumn(id, index) }}
                        onOpen={code => { void openSale(code) }}
                        onHistory={openHistory}
                        onCopy={code => { void copyCode(code) }}
                        onPrint={code => { void printOrder(code) }}
                        onPdf={code => { void downloadPdf(code) }}
                        downloadingCode={downloadingCode}
                        pageInfo={pageInfo}
                        onPage={setPage}
                        onManageStatuses={canManageStatuses ? () => setManageTab('statuses') : undefined}
                        onManageNotices={canManageStatuses ? () => setManageTab('notices') : undefined}
                        onColumnSort={canSortColumns ? (id, mode) => { void changeColumnSort(id, mode) } : undefined}
                        savingSortColumnId={savingSortColumnId}
                      />
                      )
                    : (
                      <ListOrders
                        orders={rows}
                        columns={columns}
                        columnOf={columnOf}
                        page={pageInfo[SALES_LIST_PAGE]?.page ?? 1}
                        totalPages={pageInfo[SALES_LIST_PAGE]?.totalPages ?? 0}
                        onPage={page => setPage(SALES_LIST_PAGE, page)}
                        onOpen={code => { void openSale(code) }}
                        onHistory={openHistory}
                        onCopy={code => { void copyCode(code) }}
                        onPrint={code => { void printOrder(code) }}
                        onPdf={code => { void downloadPdf(code) }}
                        downloadingCode={downloadingCode}
                        paymentNames={paymentNames}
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

      <ModalOrder
        state={detail}
        columns={columns}
        columnId={detailColumnId}
        onClose={closeSale}
        historyOpen={historyOpen}
        onHistoryOpenChange={changeHistoryOpen}
        onRetry={() => { void openSale(detail.code, false, 'keep') }}
        onPrint={code => { void printOrder(code) }}
        onPdf={code => { void downloadPdf(code) }}
        downloading={downloadingCode === detail.code}
      />

      <ModalStatusTypes
        openModalStatusTypes={manageTab !== null}
        setOpenModalStatusTypes={() => setManageTab(null)}
        initialTab={manageTab ?? undefined}
      />
      <SendNoticeModal />
      <UndoNoticeBar />
    </main>
    </OrderNoticesProvider>
  )
}
