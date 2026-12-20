'use client'

import { useSearchParams } from 'next/navigation'
import {
  usePurchaseOrder, usePurchaseOrders, usePurchaseOrderSummary
} from 'npm-pkg-hook'
import {
  useCallback, useEffect, useRef, useState
} from 'react'

import { businessToday } from '../invoices/invoice-format'
import {
  type OrderFilter, orderUrl, type OrderView, PAGE_SIZE, readOrderView
} from './order-list'

/** El listado y la cabecera se mantienen montados mientras se consulta el detalle de una orden. */
export const useOrdersList = (enabled: boolean) => {
  const params = useSearchParams()
  const [view, setView] = useState(() => readOrderView(params))
  const [input, setInput] = useState(view.search)
  const current = useRef(view)
  const update = useCallback((patch: Partial<OrderView>) => {
    const next = { ...current.current, ...patch }
    current.current = next
    setView(next)
    window.history.replaceState(null, '', orderUrl(next, window.location.search))
  }, [])
  useEffect(() => {
    const restore = () => {
      const next = readOrderView(new URLSearchParams(window.location.search))
      current.current = next
      setView(next)
      setInput(next.search)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])

  const search = input.trim()
  useEffect(() => {
    if (search === view.search) {return}
    const timer = window.setTimeout(() => update({ search, page: 1 }), 300)
    return () => window.clearTimeout(timer)
  }, [search, update, view.search])

  const { filter, orderId, page } = view
  const list = usePurchaseOrders({
    skip: !enabled,
    search: view.search,
    status: filter === 'ALL' || filter === 'OVERDUE' ? null : filter,
    overdueOnly: filter === 'OVERDUE',
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE
  })
  const counts = usePurchaseOrderSummary({ skip: !enabled, search: view.search })
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  useEffect(() => {
    if (enabled && !list.loading && !list.errorMessage && page > pages) {update({ page: pages })}
  }, [enabled, list.errorMessage, list.loading, page, pages, update])

  // Un comercio puede dejar la pestaña abierta durante la noche. Al cambiar el día, actualizar los retrasos.
  const refresh = useRef({ list: list.refetch, counts: counts.refetch })
  refresh.current = { list: list.refetch, counts: counts.refetch }
  const asOf = counts.summary?.asOf
  useEffect(() => {
    if (!asOf || !enabled) {return}
    const midnight = Date.parse(`${asOf}T00:00:00-05:00`) + 86400000
    const check = () => {
      if (businessToday() === asOf) {return}
      void Promise.allSettled([refresh.current.list(), refresh.current.counts()])
    }
    const timer = window.setTimeout(check, Math.max(1000, midnight - Date.now() + 100))
    window.addEventListener('focus', check)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', check)
    }
  }, [asOf, enabled])

  // La fila ya incluye todas las líneas. Solo el enlace externo fuera de la página requiere una lectura puntual.
  const row = orderId ? list.items.find(order => order.id === orderId) : null
  const linked = usePurchaseOrder(enabled && !row && !list.initialLoading ? orderId : null)
  const detail = row ?? (orderId && linked.order?.id === orderId ? linked.order : null)

  const select = (next: OrderFilter) => update({ filter: next, page: 1 })
  const clear = () => { setInput(''); update({ search: '', page: 1, filter: 'ALL' }) }
  const showDetail = (id: string | null, history = false) => update({ orderId: id, history })

  return {
    view, list, pages, input, setInput, select, clear, showDetail, detail, linked, counts,
    setPage: (next: number) => update({ page: Math.max(1, Math.min(next, pages)) }),
    today: asOf || businessToday(),
    filtered: filter !== 'ALL' || !!view.search,
    pending: search !== view.search
  }
}

export type OrdersList = ReturnType<typeof useOrdersList>
