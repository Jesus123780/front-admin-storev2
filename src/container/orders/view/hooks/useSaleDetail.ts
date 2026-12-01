import {
  useCallback, useRef, useState
} from 'react'

import type { OrderDetailsState, OrderRecord } from '../../types'

const EMPTY_DETAIL: OrderDetailsState = {
  open: false,
  code: '',
  loading: false,
  error: null,
  order: null
}

export interface SaleDetailDeps {
  fetchSale: (code: string) => Promise<OrderRecord>
  /** Writes `?sale=` (empty string clears it). */
  syncQuery: (code: string) => void
}

/**
 * Side-panel detail of one order plus its board-history panel state.
 * @param deps - How to load a sale and mirror it in the URL.
 * @returns Detail state and the actions that open, refresh, hide or close it.
 */
export function useSaleDetail ({ fetchSale, syncQuery }: SaleDetailDeps) {
  const [detail, setDetail] = useState<OrderDetailsState>(EMPTY_DETAIL)
  const detailSequence = useRef(0)
  const [historyOpen, setHistoryOpen] = useState(false)
  // Bumped on every explicit request to see the history, so the panel scrolls to it even if it was already expanded.
  const [historyRequest, setHistoryRequest] = useState(0)

  // `history`: whether the detail opens with the board history expanded; 'keep' refreshes the same order without touching it.
  const openSale = useCallback(async (code: string, syncUrl = true, history: boolean | 'keep' = false) => {
    const normalized = code.trim()
    if (!normalized) { return }
    const sequence = ++detailSequence.current
    if (history !== 'keep') { setHistoryOpen(history) }
    // Keep the previous order on screen while the same one reloads (no flash).
    setDetail(previous => ({ open: true, code: normalized, loading: true, error: null, order: previous.code === normalized ? previous.order : null }))
    if (syncUrl) { syncQuery(normalized) }
    try {
      const order = await fetchSale(normalized)
      if (sequence !== detailSequence.current) { return }
      setDetail({ open: true, code: normalized, loading: false, error: null, order })
    } catch (error) {
      if (sequence !== detailSequence.current) { return }
      setDetail(previous => ({ ...previous, open: true, code: normalized, loading: false, error: error instanceof Error ? error.message : 'Error consultando la orden.' }))
    }
  }, [syncQuery, fetchSale])

  const openHistory = useCallback((code: string) => {
    setHistoryRequest(n => n + 1)
    void openSale(code, true, true)
  }, [openSale])

  const changeHistoryOpen = useCallback((open: boolean) => {
    if (open) { setHistoryRequest(n => n + 1) }
    setHistoryOpen(open)
  }, [])

  /** Hides the panel without touching the URL (browser back/forward already changed it). */
  const hideSale = useCallback(() => {
    ++detailSequence.current
    setHistoryOpen(false)
    setDetail(previous => ({ ...previous, open: false }))
  }, [])

  const closeSale = useCallback(() => {
    hideSale()
    syncQuery('')
  }, [hideSale, syncQuery])

  return { detail, historyOpen, historyRequest, openSale, openHistory, changeHistoryOpen, hideSale, closeSale }
}
