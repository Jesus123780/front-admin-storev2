'use client'

import { Text } from 'pkg-components'
import { useEffect, useRef, useState } from 'react'

import { buildSessionCookies } from '../../utils/session/buildSessionCookies'
import { parseHandoffFragment, redeemDesktopHandoff } from '../../utils/session/desktopHandoff'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from './styles.module.css'

type Status = 'working' | 'failed'

/**
 * Landing of `pos-app://open?code=…`: the desktop app loads this page with the one-time
 * code in the URL fragment, exchanges it for a regular session and continues to the
 * destination. The fragment is removed from the history before anything else happens.
 */
export const DesktopHandoff = () => {
  const [handleSession] = useSetSession()
  const [status, setStatus] = useState<Status>('working')
  const startedRef = useRef(false)

  useEffect(() => {
    // The code is single use: never run twice (StrictMode, re-renders).
    if (startedRef.current) {return}
    startedRef.current = true

    const handoff = parseHandoffFragment(window.location.hash)
    window.history.replaceState(null, '', window.location.pathname)
    if (!handoff) {
      setStatus('failed')
      return
    }

    void (async () => {
      try {
        const { cookies } = buildSessionCookies(await redeemDesktopHandoff(handoff.code))
        await handleSession({ cookies })
        window.sessionStorage.removeItem('app.session.expired')
        window.sessionStorage.removeItem('app.session.logout-handled')
        window.location.replace(handoff.to)
      } catch {
        setStatus('failed')
      }
    })()
  }, [handleSession])

  return (
    <main className={styles.page} aria-live='polite' aria-busy={status === 'working'}>
      {status === 'working'
        ? (
          <>
            <span aria-hidden='true' className={styles.spinner} />
            <Text as='p' color='gray-dark' customSize='0.9375rem'>Abriendo tu sesión…</Text>
          </>
          )
        : (
          <>
            <Text as='p' customSize='1.0625rem' weight={700}>El enlace venció o ya se usó</Text>
            <Text as='p' color='gray-dark' customSize='0.875rem'>Inicia sesión desde esta aplicación para continuar.</Text>
            <a className={styles.link} href='/login'>Ir a iniciar sesión</a>
          </>
          )}
    </main>
  )
}
