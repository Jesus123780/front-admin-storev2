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

import { noticeLink } from '../../../utils/routes/noticeLinks'
import { useModalLayer } from '../create/modalLayers'
import { formatOrderDate } from '../utils/orders'
import { ChannelNotice } from './ChannelNotice'
import {
 NOTICE_PREVIEW, type NoticePreview, type OrderNotice, SEND_NOTICE
} from './graphql'
import { mutateNotice } from './mutateNotice'
import styles from './styles.module.css'
import { useOrderNoticesContext } from './useOrderNotices'

const newRequestId = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(12, '0')}`

/** «Enviar estado por WhatsApp»: el mensaje exacto, a quién va y si se puede enviar. */
function SendNotice ({ code, onClose }: { code: string, onClose: () => void }) {
  const client = useApolloClient()
  const { sendNotification } = useContext(Context)
  const { version } = useOrderNoticesContext()
  const [preview, setPreview] = useState<NoticePreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const turn = useRef(0)
  const busy = useRef(false)
  // Identidad de este envío: reintentar tras un corte no manda un segundo mensaje.
  const request = useRef({ stageId: '', id: '' })

  const load = useCallback(async () => {
    const own = ++turn.current
    setLoading(true)
    try {
      const { data } = await client.query<{ orderNotificationPreview: NoticePreview | null }>({ query: NOTICE_PREVIEW, variables: { pCodeRef: code }, fetchPolicy: 'no-cache' })
      if (own !== turn.current) { return }
      setPreview(data.orderNotificationPreview)
      setLoadError(data.orderNotificationPreview ? null : 'No encontramos ese pedido.')
    } catch {
      if (own === turn.current) { setLoadError('No pudimos preparar el mensaje. Verifica la conexión e intenta nuevamente.') }
    } finally { if (own === turn.current) { setLoading(false) } }
  }, [client, code])
  // `version`: un aviso que se estaba enviando terminó, o el pedido cambió.
  useEffect(() => { void load() }, [load, version])

  const send = async () => {
    if (!preview?.stageId || busy.current) { return }
    busy.current = true
    if (request.current.stageId !== preview.stageId) { request.current = { stageId: preview.stageId, id: newRequestId() } }
    setSending(true)
    setError(null)
    try {
      const result = await mutateNotice(client, SEND_NOTICE, { pCodeRef: code, stageId: preview.stageId, requestId: request.current.id, seenNoticeId: preview.lastNotice?.id ?? null })
      if (result.success) {
        sendNotification({ title: 'Enviando el aviso', description: `${code} · ${preview.stageName ?? ''}`, link: { ...noticeLink.sale(code), text: code }, backgroundColor: 'success' })
        onClose()

        return
      }
      setError(result.message)
      // Lo que se mostraba cambió: hay que verlo antes de volver a confirmar.
      if (result.code === 'STAGE_CHANGED' || result.code === 'ALREADY_NOTIFIED') { await load() }
    } catch (cause) {
      setError(cause instanceof Error ? `No sabemos si el aviso salió. ${cause.message}` : 'No se pudo enviar. Intenta nuevamente.')
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  if (loading && !preview) { return <div className={styles.send} aria-busy="true"><Skeleton height={20} /><Skeleton height={96} /></div> }
  const last = preview?.lastNotice ?? null
  const ready = preview !== null && last?.status !== 'SENDING' && preview.blockedCode === null && preview.channel === 'CONNECTED'

  return (
    <div className={styles.send}>
      {preview && (
        <>
          <p className={styles.recipient}>
            <strong>{preview.recipientName ?? 'Cliente sin nombre'}</strong>
            {preview.recipientTail && <span> · WhatsApp terminado en {preview.recipientTail}</span>}
          </p>
          {preview.message && <Bubble text={preview.message} />}
          {last && <LastNotice notice={last} />}
          {preview.blockedMessage
            ? <p className={styles.problem} role="alert">{preview.blockedMessage}</p>
            : <ChannelNotice channel={preview.channel} />}
        </>
      )}
      {(error ?? (preview ? null : loadError)) && <p className={styles.problem} role="alert">{error ?? loadError}</p>}
      <div className={styles.footer}>
        <Button type="button" onClick={onClose}>Cancelar</Button>
        <Button type="button" primary disabled={!ready || sending} loading={sending} onClick={() => { void send() }}>Enviar aviso</Button>
      </div>
    </div>
  )
}

/** Lo que ya salió, o pudo salir, de esta etapa: evita escribirle dos veces sin saberlo. */
function LastNotice ({ notice }: { notice: OrderNotice }) {
  const date = formatOrderDate(notice.processedAt ?? notice.createdAt)
  if (notice.status === 'SENDING') { return <p className={styles.warning} role="status">Ya se está enviando un aviso de esta etapa. Espera a que termine.</p> }
  if (notice.status === 'UNCONFIRMED') { return <p className={styles.warning}>No pudimos confirmar si salió el aviso anterior de esta etapa ({date}). Revisa el chat antes de enviar otro.</p> }

  return <p className={styles.muted}>Ya se envió un aviso de esta etapa ({date}). Si continúas, el cliente recibirá otro.</p>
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
