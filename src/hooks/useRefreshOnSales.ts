'use client'

import { useCashRealtime } from 'npm-pkg-hook'
import { useEffect, useRef } from 'react'

/**
 * Runs `refresh` after every committed sale, refund or cancellation of the store. It listens to the
 * `SALES` topic of the cash signal (`cashManagementChanged`), which the backend publishes on its
 * RxJS event bus after each commit. A burst of sales triggers a single refresh, `delayMs` after the
 * last one.
 * @param storeId - Store of the session.
 * @param enabled - Subscribe only when true.
 * @param refresh - What to reload (e.g. Apollo refetches).
 * @param delayMs - Wait after the last signal.
 */
export function useRefreshOnSales (storeId: string | null | undefined, enabled: boolean, refresh: () => unknown, delayMs = 800): void {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(refresh)
  latest.current = refresh

  useCashRealtime(storeId ?? '', enabled && Boolean(storeId), event => {
    if (!event.topics.includes('SALES')) {return}
    if (timer.current) {clearTimeout(timer.current)}
    timer.current = setTimeout(() => {
      timer.current = null
      void Promise.resolve(latest.current()).catch(() => undefined)
    }, delayMs)
  }, () => undefined)

  useEffect(() => () => { if (timer.current) {clearTimeout(timer.current)} }, [])
}
