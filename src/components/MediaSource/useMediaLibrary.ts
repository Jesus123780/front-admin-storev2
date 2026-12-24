import { useApolloClient } from '@apollo/client'
import type { MediaPickerAccount, MediaPickerItem } from 'pkg-components'
import {
 useCallback, useEffect, useRef, useState 
} from 'react'

import {
 MEDIA_SOURCE_ITEMS, type MediaPage, type MediaProvider 
} from './queries'

export interface MediaProblem {
  reason: string | null
  message: string
}

interface LibraryState {
  account: MediaPickerAccount | null
  items: MediaPickerItem[]
  cursor: string | null
  status: 'idle' | 'loading' | 'loading-more'
  /** The first page failed: nothing to show. */
  problem: MediaProblem | null
  moreError: string | null
}

const EMPTY: LibraryState = { account: null, items: [], cursor: null, status: 'idle', problem: null, moreError: null }
const NETWORK_PROBLEM: MediaProblem = { reason: 'OFFLINE', message: 'No se pudo consultar la galería. Revisa la conexión e inténtalo de nuevo.' }

export interface MediaLibrary extends LibraryState {
  load: (refresh?: boolean) => void
  loadMore: () => void
  reset: () => void
}

/** Posts of the connected account, page by page. Answers that arrive late (closed, reloaded) are ignored. */
export const useMediaLibrary = (provider: MediaProvider): MediaLibrary => {
  const client = useApolloClient()
  const [state, setState] = useState<LibraryState>(EMPTY)
  const stateRef = useRef(state)
  const requestRef = useRef(0)
  const update = useCallback((next: LibraryState): void => { stateRef.current = next; setState(next) }, [])
  useEffect(() => () => { requestRef.current += 1 }, [])

  const fetchPage = useCallback(async (after: string | null, refresh: boolean): Promise<void> => {
    const request = ++requestRef.current
    const base = after === null ? { ...EMPTY, account: stateRef.current.account } : { ...stateRef.current, moreError: null }
    update({ ...base, status: after === null ? 'loading' : 'loading-more' })
    let page: MediaPage | undefined
    try {
      const { data } = await client.query<{ mediaSourceItems: MediaPage }>({
        query: MEDIA_SOURCE_ITEMS, variables: { provider, after, refresh }, fetchPolicy: 'no-cache'
      })
      page = data?.mediaSourceItems
    } catch { /* reported below */ }
    if (request !== requestRef.current) {return}

    if (!page?.success) {
      const problem = page ? { reason: page.reason, message: page.message } : NETWORK_PROBLEM
      // The account is no longer usable: say it instead of keeping a gallery that cannot be imported.
      const lost = ['NOT_CONNECTED', 'EXPIRED', 'REVOKED', 'PERMISSION_MISSING'].includes(problem.reason ?? '')
      update(after === null || lost ? { ...EMPTY, problem } : { ...base, status: 'idle', moreError: problem.message })
      return
    }
    // A post published while browsing shifts the pages: the same one can come twice.
    const known = new Set(base.items.map(item => item.id))
    update({
      account: page.account ?? base.account,
      items: [...base.items, ...page.items.filter(item => !known.has(item.id))],
      cursor: page.nextCursor, status: 'idle', problem: null, moreError: null
    })
  }, [client, provider, update])

  const load = useCallback((refresh = false): void => { void fetchPage(null, refresh) }, [fetchPage])
  const loadMore = useCallback((): void => {
    const { cursor, status } = stateRef.current
    if (cursor !== null && status === 'idle') {void fetchPage(cursor, false)}
  }, [fetchPage])
  const reset = useCallback((): void => { requestRef.current += 1; update(EMPTY) }, [update])

  return { ...state, load, loadMore, reset }
}
