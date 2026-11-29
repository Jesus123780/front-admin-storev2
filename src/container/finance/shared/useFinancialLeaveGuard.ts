'use client'

import {
 useCallback, useEffect, useRef 
} from 'react'

export const BUSY_LEAVE_MESSAGE = 'Hay una operación de dinero en curso. Espera a que termine antes de salir.'
export const DIRTY_LEAVE_MESSAGE = 'Tienes un conteo o una operación sin guardar. Si sales, se pierde. ¿Salir de todos modos?'

/**
 * Inline-page equivalent of AwesomeModal's `preventClose` / `onBeforeClose` for
 * financial flows (opening, counting, closing, refunds):
 *  - while `busy` (a mutation is in flight) leaving is blocked: reload/close tab
 *    asks the browser to confirm and in-app links do nothing;
 *  - while `dirty` (unsaved count or form) leaving asks for confirmation.
 * `confirmLeave()` applies the same rule to in-page switches (tabs, another sale).
 * The browser back button cannot be blocked in the App Router; reload/close can.
 */
export function useFinancialLeaveGuard ({ busy, dirty }: { busy: boolean, dirty: boolean }) {
  const state = useRef({ busy, dirty })
  state.current = { busy, dirty }

  const confirmLeave = useCallback((): boolean => {
    if (state.current.busy) {
      window.alert(BUSY_LEAVE_MESSAGE)
      return false
    }
    return !state.current.dirty || window.confirm(DIRTY_LEAVE_MESSAGE)
  }, [])

  const guarded = busy || dirty
  useEffect(() => {
    if (!guarded) {return undefined}
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Legacy browsers need a non-empty returnValue to show the prompt.
      event.returnValue = ''
    }
    // Capture phase on document runs before React's root listeners, so a blocked
    // click never reaches next/link's onClick.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {return}
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) {return}
      const url = new URL(anchor.href, window.location.href)
      if (url.origin !== window.location.origin) {return}
      if (url.pathname === window.location.pathname && url.search === window.location.search) {return}
      if (confirmLeave()) {return}
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [guarded, confirmLeave])

  return { confirmLeave }
}
