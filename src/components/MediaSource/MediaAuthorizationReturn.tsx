'use client'

import { Text } from 'pkg-components'
import {
 useEffect, useRef, useState 
} from 'react'

import { MEDIA_AUTHORIZATION_CHANNEL } from './authorize'
import styles from './return.module.css'

const REPLY_MS = 4_000
const UUID = /^[0-9a-f-]{36}$/i

/**
 * Return page for browsers that separate the authorization window from the app (installed apps on
 * Android). Hands the result to the tab that is waiting; by itself it cannot connect anything.
 */
export const MediaAuthorizationReturn = () => {
  const [status, setStatus] = useState<'working' | 'done' | 'failed'>('working')
  const startedRef = useRef(false)

  useEffect(() => {
    if (startedRef.current) {return}
    startedRef.current = true
    const params = new URLSearchParams(window.location.hash.slice(1))
    window.history.replaceState(null, '', window.location.pathname)
    const transactionId = params.get('transactionId') ?? ''
    if (!UUID.test(transactionId) || typeof BroadcastChannel === 'undefined') {
      setStatus('failed')
      return
    }
    const channel = new BroadcastChannel(MEDIA_AUTHORIZATION_CHANNEL)
    const succeeded = params.get('status') === 'success'
    const timer = setTimeout(() => { channel.close(); setStatus('failed') }, REPLY_MS)
    channel.onmessage = (event: MessageEvent<{ type?: string, transactionId?: string } | null>) => {
      if (event.data?.type !== 'received' || event.data.transactionId !== transactionId) {return}
      clearTimeout(timer)
      channel.close()
      setStatus(succeeded ? 'done' : 'failed')
      if (succeeded) {window.close()}
    }
    channel.postMessage({ transactionId, status: params.get('status'), assertion: params.get('assertion') ?? undefined })
  }, [])

  return (
    <main aria-busy={status === 'working'} aria-live='polite' className={styles.page}>
      <Text as='p' customSize='1.0625rem' weight={700}>
        {{ working: 'Terminando la conexión…', done: 'Autorización recibida', failed: 'No se completó la conexión' }[status]}
      </Text>
      {status !== 'working' && (
        <Text as='p' color='gray-dark' customSize='0.875rem'>
          {status === 'done'
            ? 'Cierra esta ventana y vuelve a la aplicación: tu formulario sigue abierto.'
            : 'Vuelve a la aplicación e inicia la conexión de nuevo desde la galería.'}
        </Text>
      )}
    </main>
  )
}
