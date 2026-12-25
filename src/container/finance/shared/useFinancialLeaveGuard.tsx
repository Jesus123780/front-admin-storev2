'use client'

import { useRouter } from 'next/navigation'
import {
 AwesomeModal, Button, Text
} from 'pkg-components'
import React, {
 useCallback, useContext, useEffect, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'

export const BUSY_LEAVE_MESSAGE = 'Hay una operación de dinero en curso. Espera a que termine antes de salir.'
export const DIRTY_LEAVE_TITLE = 'Tienes cambios sin guardar'
export const DIRTY_LEAVE_MESSAGE = 'Si sales ahora, se pierde el conteo o la operación que estás registrando.'

interface PendingLeave {
  run: () => void
}

/**
 * Guard for financial flows (opening, counting, closing, refunds, cancellations):
 *  - `busy` (a mutation is in flight): leaving is blocked and a notification explains why;
 *  - `dirty` (unsaved count or form): leaving opens a modal with "Seguir aquí" / "Salir sin guardar".
 * `requestLeave(proceed)` runs `proceed` right away when it is safe, or after the user confirms.
 * Render `leaveDialog` once in the page. Reload/close uses the browser prompt (it cannot be customized);
 * in-app links are intercepted and go through the same modal.
 */
export function useFinancialLeaveGuard ({ busy, dirty }: { busy: boolean, dirty: boolean }) {
  const state = useRef({ busy, dirty })
  state.current = { busy, dirty }
  // Set once a link navigation is confirmed, so the browser prompt does not fire a second time.
  const leaving = useRef(false)
  const { sendNotification } = useContext(Context)
  const router = useRouter()
  const [pending, setPending] = useState<PendingLeave | null>(null)

  const notifyBusy = useCallback(() => {
    sendNotification({ title: 'Operación en curso', description: BUSY_LEAVE_MESSAGE, backgroundColor: 'warning' })
  }, [sendNotification])

  const requestLeave = useCallback((proceed: () => void): void => {
    if (state.current.busy) {
      notifyBusy()
      return
    }
    if (state.current.dirty) {
      setPending({ run: proceed })
      return
    }
    proceed()
  }, [notifyBusy])

  const guarded = busy || dirty
  useEffect(() => {
    if (!guarded) {return undefined}
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current) {return}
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
      if (!state.current.busy && !state.current.dirty) {return}
      event.preventDefault()
      event.stopPropagation()
      // Client-side navigation keeps the Apollo cache and app state (as next/link did).
      requestLeave(() => {
        leaving.current = true
        router.push(`${url.pathname}${url.search}${url.hash}`)
      })
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [guarded, requestLeave, router])

  const leaveDialog = (
    <AwesomeModal
      show={pending !== null}
      title={DIRTY_LEAVE_TITLE}
      size='small'
      footer={false}
      customHeight='auto'
      padding={20}
      borderRadius='14px'
      onHide={() => setPending(null)}
      onCancel={() => setPending(null)}
    >
      <Text as='p'>{DIRTY_LEAVE_MESSAGE}</Text>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <Button title='Seguir aquí' primary={false} type='button' onClick={() => setPending(null)}>Seguir aquí</Button>
        <Button
          title='Salir sin guardar'
          primary
          type='button'
          onClick={() => {
            const next = pending
            setPending(null)
            if (state.current.busy) {
              notifyBusy()
              return
            }
            next?.run()
          }}
        >
          Salir sin guardar
        </Button>
      </div>
    </AwesomeModal>
  )

  return { requestLeave, leaveDialog }
}
