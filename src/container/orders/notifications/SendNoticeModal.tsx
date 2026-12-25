'use client'

import { useApolloClient } from '@apollo/client'
import {
 AwesomeModal, Button, Skeleton 
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import {
 useCallback, useContext, useEffect, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import { Context } from '@/context/Context'

import { useModalLayer } from '../create/modalLayers'
import { formatOrderDate } from '../utils/orders'
import { ChannelNotice } from './ChannelNotice'
import {
 NOTICE_PREVIEW, type NoticePayload, type NoticePreview, SEND_NOTICE
} from './graphql'
import styles from './styles.module.css'
import { useOrderNoticesContext } from './useOrderNotices'

const newRequestId = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(12, '0')}`

/** «Enviar estado por WhatsApp»: el mensaje exacto, a quién va y si se puede enviar. */
function SendNotice ({ code, onClose }: { code: string, onClose: () => void }) {
  const client = useApolloClient()
  const { sendNotification } = useContext(Context)
  const [preview, setPreview] = useState<NoticePreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Identidad de este envío: reintentar tras un corte no manda un segundo mensaje.
  const requestId = useRef(newRequestId())

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await client.query<{ orderNotificationPreview: NoticePreview | null }>({ query: NOTICE_PREVIEW, variables: { pCodeRef: code }, fetchPolicy: 'no-cache' })
      setPreview(data.orderNotificationPreview)
      if (!data.orderNotificationPreview) { setError('No encontramos ese pedido.') }
    } catch {
      setError('No pudimos preparar el mensaje. Verifica la conexión e intenta nuevamente.')
    } finally { setLoading(false) }
  }, [client, code])
  useEffect(() => { void load() }, [load])

  const send = async () => {
    if (!preview?.stageId || sending) { return }
    setSending(true)
    setError(null)
    try {
      const { data } = await client.mutate<{ sendOrderNotification: NoticePayload }>({
        mutation: SEND_NOTICE, variables: { pCodeRef: code, stageId: preview.stageId, requestId: requestId.current }
      })
      const result = data!.sendOrderNotification
      if (result.success) {
        sendNotification({ title: 'Enviando el aviso', description: `${code} · ${preview.stageName ?? ''}`, backgroundColor: 'success' })
        onClose()

        return
      }
      setError(result.message)
      if (result.code === 'STAGE_CHANGED') { await load() }
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'No se pudo enviar. Intenta nuevamente.')
    } finally { setSending(false) }
  }

  if (loading && !preview) { return <div className={styles.send} aria-busy="true"><Skeleton height={20} /><Skeleton height={96} /></div> }
  const ready = preview !== null && preview.blockedCode === null && preview.channel === 'CONNECTED'

  return (
    <div className={styles.send}>
      {preview && (
        <>
          <p className={styles.recipient}>
            <strong>{preview.recipientName ?? 'Cliente sin nombre'}</strong>
            {preview.recipientTail && <span> · WhatsApp terminado en {preview.recipientTail}</span>}
          </p>
          {preview.message && <Bubble text={preview.message} />}
          {preview.lastSent && <p className={styles.muted}>Ya se envió un aviso de esta etapa: {formatOrderDate(preview.lastSent.processedAt ?? preview.lastSent.createdAt)}</p>}
          {preview.blockedMessage
            ? <p className={styles.problem} role="alert">{preview.blockedMessage}</p>
            : <ChannelNotice channel={preview.channel} />}
        </>
      )}
      {error && <p className={styles.problem} role="alert">{error}</p>}
      <div className={styles.footer}>
        <Button type="button" onClick={onClose}>Cancelar</Button>
        <Button type="button" primary disabled={!ready || sending} loading={sending} onClick={() => { void send() }}>Enviar aviso</Button>
      </div>
    </div>
  )
}

/** Mensaje como lo verá el cliente. */
export const Bubble = ({ text }: { text: string }) => (
  <div className={styles.chat}>
    <span className={styles.srOnly}>Mensaje que recibirá el cliente:</span>
    <p className={styles.bubble}>{text}</p>
  </div>
)

export function SendNoticeModal () {
  const { sendingCode, closeSend } = useOrderNoticesContext()
  const zIndex = useModalLayer(sendingCode !== null)
  if (sendingCode === null || typeof document === 'undefined') { return null }

  return createPortal(
    <AwesomeModal
      customHeight="min-content"
      footer={false}
      header
      onCancel={() => false}
      onConfirm={closeSend}
      onHide={closeSend}
      padding={20}
      question={false}
      show
      size={MODAL_SIZES.small}
      subtitle={`Pedido ${sendingCode}`}
      title="Enviar estado por WhatsApp"
      zIndex={zIndex}
    >
      <SendNotice key={sendingCode} code={sendingCode} onClose={closeSend} />
    </AwesomeModal>,
    document.body
  )
}
