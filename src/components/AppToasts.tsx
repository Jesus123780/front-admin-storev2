'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { Toast, ToastPosition } from 'pkg-components'
import {
 type MouseEvent, useContext, useEffect 
} from 'react'

import { Context } from '@/context/Context'
import { forgetFinishedModal, usableLink } from '@/utils/routes/noticeLinks'
import {
  type SessionEvent, sessionToast, takeSessionNotice
} from '@/utils/session/sessionNotice'

/** One queue for public pages, the admin shell and redirects between them. */
export function AppToasts() {
  const { messagesToast, toastPosition, deleteToast, sendNotification } = useContext(Context)
  const pathname = usePathname()
  const search = useSearchParams()?.toString()
  const here = `${pathname ?? ''}${search ? `?${search}` : ''}`

  useEffect(() => {
    let channel: BroadcastChannel | undefined
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('app.session.events')
      }
    } catch { /* Private browsing may restrict cross-tab messaging. */ }

    let pending: SessionEvent | null = null
    const showPending = () => {
      if (document.hidden || !pending) {return}
      sendNotification(sessionToast(pending, true))
      pending = null
    }
    if (channel) {
      channel.onmessage = ({ data }) => {
        if (data !== 'login' && data !== 'logout') {return}
        pending = data
        showPending()
      }
    }
    const event = takeSessionNotice()
    if (event && !new URLSearchParams(location.search).has('sessionExpired')) {
      const signedIn = document.cookie.split(';').some(cookie => /^session=.+/.test(cookie.trim()))
      if (signedIn === (event === 'login')) {
        sendNotification(sessionToast(event))
        channel?.postMessage(event)
      }
    }
    document.addEventListener('visibilitychange', showPending)
    return () => {
      document.removeEventListener('visibilitychange', showPending)
      channel?.close()
    }
  }, [sendNotification])

  const onLinkClick = (event: MouseEvent) => {
    // Abrir en otra pestaña no saca de esta pantalla.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {return}
    const href = event.target instanceof Element ? event.target.closest('a')?.getAttribute('href') : null
    if (href?.startsWith('/')) {forgetFinishedModal(href)}
  }

  return (
    // Los avisos van en un portal, pero sus eventos de React llegan hasta aquí.
    <div onClickCapture={onLinkClick} style={{ display: 'contents' }}>
      <Toast
        position={ToastPosition[toastPosition]}
        toastList={messagesToast.map(toast => ({ ...toast, title: toast.title ?? '', description: toast.description ?? '', link: usableLink(toast.link, here) }))}
        autoDelete
        autoDeleteTime={5000}
        maxVisible={5}
        stackOffsetY={15}
        stackScaleStep={0.025}
        exitAnimationDuration={250}
        exitStagger={100}
        visibleCounter={false}
        showProgress
        dismissOnClick={false}
        stackHoverLift={false}
        usePortal
        deleteToast={deleteToast}
      />
    </div>
  )
}
