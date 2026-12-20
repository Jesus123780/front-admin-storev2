'use client'

import { useRouter } from 'next/navigation'
import {
  type GoodsReceipt,
  type GoodsReceiptLine,
  newPurchaseRequestKey,
  useGoodsReceiptLoader,
  useGoodsReceiptMutations,
  useSupplierCreditMutations
} from 'npm-pkg-hook'
import {
  formatExactMoney,
  getGlobalStyle,
  Icon,
  Pagination
} from 'pkg-components'
import {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { buildPaginationItems } from '../../management/helpers'
import { PurchaseGuide } from '../components/PurchaseGuide'
import { RelatedFilter, useRelatedFilter } from '../components/RelatedFilter'
import { ReceiptDetailPanel } from './components/ReceiptDetailPanel'
import {
  ReceiptsEmpty, ReceiptsError, ReceiptsNoResults, ReceiptsSkeleton
} from './components/ReceiptsStates'
import { ReceiptsSummary } from './components/ReceiptsSummary'
import { ReceiptsTable } from './components/ReceiptsTable'
import { ReceiptsToolbar } from './components/ReceiptsToolbar'
import { RECEIPTS_PAGE_SIZE } from './receipt-format'
import styles from './receipts.module.css'
import { useReceiptsView } from './useReceiptsView'

/**
 * Recepciones de mercancía: entradas de inventario valoradas (Dr Inventario / Cr Recepciones por facturar).
 * Consulta con filtros, orden y paginación en el servidor; detalle en panel lateral sin perder la posición.
 */
export const GoodsReceiptsView = () => {
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const permissions = useMemo(() => ({
    canOpenOrders: canOperation('purchaseOrders', 'QUERY'),
    canInvoice: canOperation('registerSupplierInvoice'),
    canReturn: canOperation('returnGoodsToSupplier'),
    canReverse: canOperation('reverseGoodsReceipt'),
    canOpenSuppliers: canOperation('thirdParties', 'QUERY'),
    canOpenProducts: canOperation('productFoodsAll', 'QUERY'),
    canOpenInvoices: canOperation('supplierInvoices', 'QUERY'),
    canOpenMovements: canOperation('goodsReceiptMovements', 'QUERY')
  }), [canOperation])
  const scope = useRelatedFilter('order')
  const view = useReceiptsView({ canQuerySuppliers: canOperation('thirdParties', 'QUERY'), purchaseOrderId: scope.id })
  const { reverseGoodsReceipt, saving } = useGoodsReceiptMutations()
  const credit = useSupplierCreditMutations()
  const { loadGoodsReceipt } = useGoodsReceiptLoader()
  /**
   * Clave de idempotencia por intención de devolución (línea + cantidad + motivo). Se reutiliza en los reintentos:
   * si la primera llegó al servidor pero la respuesta se perdió, el reintento devuelve la ya registrada y no duplica.
   * Cambiar cantidad o motivo es otra intención y lleva clave nueva (el servidor rechaza la misma clave con otro
   * contenido). Se descarta tras el éxito.
   */
  const returnKeys = useRef(new Map<string, { intent: string, key: string }>())

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<GoodsReceipt | null>(null)
  // Versión vigente si sigue en la página; si un filtro la sacó de la página, la última conocida.
  const detail = view.findReceipt(selectedId) ?? (snapshot?.id === selectedId ? snapshot : null)

  // `?receipt=<id>` guarda la recepción abierta: al volver desde el proveedor, la orden, un producto o una
  // factura (botón Atrás), el panel se reabre. Se lee con window.location para no exigir Suspense en la página.
  const syncUrl = useCallback((id: string | null) => {
    const params = new URLSearchParams(window.location.search)
    if (id) {params.set('receipt', id)} else {params.delete('receipt')}
    const query = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`)
  }, [])
  const openDetail = useCallback((receipt: GoodsReceipt) => {
    setSelectedId(receipt.id)
    setSnapshot(receipt)
    syncUrl(receipt.id)
  }, [syncUrl])
  const closeDetail = useCallback(() => { setSelectedId(null); syncUrl(null) }, [syncUrl])
  // Solo al montar: la URL de llegada decide qué recepción reabrir (el ref evita repetirlo si el loader cambia).
  const restored = useRef(false)
  const openedOrder = useRef<string | null>(null)
  useEffect(() => {
    if (restored.current) {return}
    restored.current = true
    const id = new URLSearchParams(window.location.search).get('receipt')
    if (!id) {return}
    openedOrder.current = scope.id
    setSelectedId(id)
    loadGoodsReceipt(id)
      .then(fresh => {
        if (fresh && (!scope.id || fresh.purchaseOrderId === scope.id)) {setSnapshot(fresh)} else { setSelectedId(null); syncUrl(null) }
      })
      .catch(() => { setSelectedId(null); syncUrl(null) })
  }, [loadGoodsReceipt, scope.id, syncUrl])

  // Una sola entrega lleva al detalle. Si hay varias, el comercio elige la que quiere consultar.
  const { list, filters } = view
  useEffect(() => {
    if (!scope.id || openedOrder.current === scope.id || list.loading || list.initialLoading || list.errorMessage) {return}
    openedOrder.current = scope.id
    const receipt = list.items[0]
    if (!selectedId && list.total === 1 && receipt?.purchaseOrderId === scope.id) {openDetail(receipt)}
  }, [list.errorMessage, list.initialLoading, list.items, list.loading, list.total, openDetail, scope.id, selectedId])

  const goToInvoice = useCallback((receipt: GoodsReceipt) => {
    const params = new URLSearchParams({ supplier: receipt.thirdPartyId, receipt: receipt.id })
    router.push(`/purchases/invoices?${params}`)
  }, [router])
  const goToOrder = useCallback((receipt: GoodsReceipt) => {
    if (!receipt.purchaseOrderId) {return}
    router.push(`/purchases/orders?${new URLSearchParams({ order: receipt.purchaseOrderId })}`)
  }, [router])
  const goToOrders = useCallback(() => router.push('/purchases/orders'), [router])

  const failed = (title: string, error: unknown) => sendNotification({
    title,
    description: error instanceof Error && error.message ? error.message : 'Error de conexión. Intenta de nuevo.',
    backgroundColor: 'error'
  })

  // El panel puede mostrar una recepción que el filtro ya sacó de la página: se relee del servidor.
  const refreshSnapshot = async (id: string) => {
    try {
      const fresh = await loadGoodsReceipt(id)
      if (fresh) {setSnapshot(current => current?.id === id ? fresh : current)}
    } catch {
      // La devolución ya quedó registrada; la lista se refresca por sí sola.
    }
  }

  const returnLine = async (line: GoodsReceiptLine, qty: number, reason: string): Promise<boolean> => {
    const intent = `${qty}|${reason}`
    const pending = returnKeys.current.get(line.id)
    const key = pending?.intent === intent ? pending.key : newPurchaseRequestKey()
    returnKeys.current.set(line.id, { intent, key })
    let result: Awaited<ReturnType<typeof credit.returnGoodsToSupplier>>
    try {
      result = await credit.returnGoodsToSupplier(key, line.id, qty, reason)
    } catch {
      // Sin respuesta no se sabe si el servidor la registró: se releen recepción, lista e indicadores
      // para que el usuario vea las cantidades vigentes antes de reintentar (con otra cantidad la clave cambia).
      if (selectedId) {void refreshSnapshot(selectedId)}
      view.list.refetch().catch(() => undefined)
      view.summary.refetch().catch(() => undefined)
      sendNotification({
        title: 'No se pudo devolver',
        description: 'No pudimos confirmar la devolución. Revisa las cantidades actualizadas antes de intentarlo de nuevo.',
        backgroundColor: 'error'
      })
      return false
    }
    if (result?.success) {
      returnKeys.current.delete(line.id)
      if (selectedId) {void refreshSnapshot(selectedId)}
    }
    sendNotification({
      title: result?.success ? 'Devolución registrada' : 'No se pudo devolver',
      description: result?.success
        ? `Salió del inventario al costo de compra (${formatExactMoney(result.cost ?? '0')})`
        : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    return Boolean(result?.success)
  }

  const reverse = async (receipt: GoodsReceipt, reason: string): Promise<boolean> => {
    let result: Awaited<ReturnType<typeof reverseGoodsReceipt>>
    try {
      result = await reverseGoodsReceipt(receipt.id, reason)
    } catch (error) {
      failed('No se pudo revertir', error)
      return false
    }
    sendNotification({
      title: result?.success ? 'Recepción revertida' : 'No se pudo revertir',
      description: result?.success ? 'Se retiró el inventario y se reversó el asiento' : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success && result.receipt) {setSnapshot(result.receipt)}
    return Boolean(result?.success)
  }

  const hasRows = list.items.length > 0
  // «Sin recepciones» solo si el comercio no tiene ninguna; si no, es «sin coincidencias».
  const storeIsEmpty = view.summary.summary !== null && view.summary.summary.total === 0 && !view.filtered && !scope.id
  const clearScope = () => { scope.remove(); view.setPage(1) }
  const noResultsCopy = scope.id && !view.filtered && !filters.status
    ? 'Esta orden todavía no tiene recepciones registradas.'
    : filters.status === 'REVERSED'
    ? 'No hay recepciones revertidas con los filtros actuales.'
    : filters.status === 'POSTED'
      ? 'No hay recepciones registradas con los filtros actuales.'
      : 'Prueba con otro número, proveedor o rango de fechas.'

  const renderBody = () => {
    if (list.errorMessage && !hasRows) {return <ReceiptsError message={list.errorMessage} onRetry={() => { void list.refetch() }} />}
    if (list.initialLoading) {return <ReceiptsSkeleton />}
    if (!hasRows) {
      if (storeIsEmpty) {return <ReceiptsEmpty onOpenOrders={permissions.canOpenOrders ? goToOrders : null} />}
      return (
        <ReceiptsNoResults
          description={noResultsCopy}
          onClear={view.filtered ? view.clear : filters.status ? () => view.change({ status: null }) : scope.id ? clearScope : null}
        />
      )
    }
    return (
      <>
        {list.errorMessage && (
          <div className={styles.notice} role='alert'>
            No se pudo actualizar la lista: {list.errorMessage}{' '}
            <button className={styles.secondaryButton} onClick={() => { void list.refetch() }} type='button'>Reintentar</button>
          </div>
        )}
        <ReceiptsTable
          loading={list.loading}
          onInvoice={goToInvoice}
          onOpenOrder={goToOrder}
          onSortChange={view.onSortChange}
          onView={openDetail}
          page={view.page}
          pageSize={RECEIPTS_PAGE_SIZE}
          permissions={permissions}
          receipts={list.items}
          selectedId={selectedId}
          totalPages={view.totalPages}
        />
        {view.totalPages > 1 && (
          <footer className={styles.pagination}>
            <span className={styles.resultMeta}>Página {view.page} de {view.totalPages}</span>
            <Pagination
              currentPage={view.page}
              handleNextPage={() => view.setPage(view.page + 1)}
              handleOnClick={view.setPage}
              handlePrevPage={() => view.setPage(view.page - 1)}
              isVisableButtonLeft={view.page > 1}
              isVisableButtonRight={view.page < view.totalPages}
              isVisableButtons
              items={buildPaginationItems(view.totalPages)}
              loading={list.loading}
            />
          </footer>
        )}
      </>
    )
  }

  return (
    <section aria-busy={list.loading} className={styles.page}>
      {/* El título lo pone el encabezado global; aquí van la explicación y el acceso a órdenes. */}
      <div className={styles.intro}>
        <PurchaseGuide current='receipts' />
        {permissions.canOpenOrders && (
          <button className={styles.linkButton} onClick={goToOrders} type='button'>
            <Icon color={getGlobalStyle('--color-primary-red')} icon='IconInvoice' size={16} />
            Órdenes de compra
          </button>
        )}
      </div>

      {scope.id && (
        <RelatedFilter
          description={scope.movements && permissions.canOpenMovements ? 'Abre una recepción para consultar sus movimientos de inventario.' : 'Solo se muestran las recepciones de esta orden.'}
          label={scope.orderLabel}
          onRemove={clearScope}
        />
      )}

      {!storeIsEmpty && (
        <ReceiptsSummary
          errorMessage={view.summary.errorMessage}
          loading={view.summary.loading}
          onShowPending={filters.pendingInvoice ? null : () => view.change({ pendingInvoice: true, status: filters.status === 'REVERSED' ? null : filters.status })}
          summary={view.summary.summary}
        />
      )}

      {!storeIsEmpty && (
        <ReceiptsToolbar
          filters={filters}
          onChange={view.change}
          onClear={view.clear}
          onSearch={view.setSearchInput}
          searchInput={view.searchInput}
          loading={list.loading}
          searching={list.loading && view.searchInput.trim() !== ''}
          summary={view.summary.summary}
          suppliers={canOperation('thirdParties', 'QUERY') ? view.suppliers : null}
          total={list.initialLoading || list.errorMessage ? null : list.total}
        />
      )}

      <div aria-busy={list.loading} className={styles.tableWrap}>
        {renderBody()}
      </div>

      <ReceiptDetailPanel
        busy={saving || credit.saving}
        onClose={closeDetail}
        onInvoice={goToInvoice}
        onOpenOrder={goToOrder}
        onReturn={returnLine}
        onReverse={reverse}
        open={detail !== null}
        permissions={permissions}
        // Al cerrar se conserva la última mostrada para que el panel no se vacíe durante la animación de salida.
        receipt={detail ?? snapshot}
      />
    </section>
  )
}
