'use client'

import { useApolloClient } from '@apollo/client'
import {
 ActivityTimeline, CollapsibleSection, ToggleSwitch 
} from 'pkg-components'
import {
 useCallback, useContext, useEffect, useRef, useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../context/AccessContext'
import { formatOrderDate } from '../utils/orders'
import {
 NOTICE_HISTORY, NOTICE_PREVIEW, type NoticePreview, type OrderNotice, SET_NOTICE_OPT_OUT
} from './graphql'
import { noticeView } from './model'
import { mutateNotice } from './mutateNotice'
import styles from './styles.module.css'
import { useOrderNoticesContext } from './useOrderNotices'
import { usePendingNotice } from './usePendingNotice'

const TIMELINE_TONE = { success: 'success', info: 'progress', neutral: 'expired', warning: 'pending', danger: 'failed' } as const

/** Avisos de un pedido en su detalle: historial, envío manual y preferencia del cliente. */
export function OrderNoticesSection ({ code }: { code: string }) {
  const client = useApolloClient()
  const { available, openSend, version, noticeOf } = useOrderNoticesContext()
  const { canOperation } = useAccess()
  const { sendNotification } = useContext(Context)
  const [history, setHistory] = useState<OrderNotice[] | null>(null)
  const [preview, setPreview] = useState<NoticePreview | null>(null)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const { saving: deciding, skip, sendNow } = usePendingNotice()
  const turn = useRef(0)

  const load = useCallback(async () => {
    if (!available || !open) { return }
    const own = ++turn.current
    try {
      const options = { variables: { pCodeRef: code }, fetchPolicy: 'no-cache' as const }
      const [rows, detail] = await Promise.all([
        client.query<{ orderNotificationHistory: OrderNotice[] }>({ query: NOTICE_HISTORY, ...options }),
        client.query<{ orderNotificationPreview: NoticePreview | null }>({ query: NOTICE_PREVIEW, ...options })
      ])
      if (own !== turn.current) { return }
      setHistory(rows.data.orderNotificationHistory)
      setPreview(detail.data.orderNotificationPreview)
      setFailed(false)
    } catch { if (own === turn.current) { setFailed(true) } }
  }, [available, client, code, open])
  useEffect(() => { void load() }, [load, version])
  if (!available) { return null }

  const last = noticeOf(code)
  const canSkip = canOperation('cancelOrderNotification')
  const decide = (notice: OrderNotice, action: typeof skip) => { void action(notice).then(() => load()) }

  const changeOptOut = async (optedOut: boolean) => {
    setSaving(true)
    try {
      const result = await mutateNotice(client, SET_NOTICE_OPT_OUT, { pCodeRef: code, optedOut })
      sendNotification({ title: result.success ? 'Preferencia guardada' : 'No se guardó', description: result.message, backgroundColor: result.success ? 'success' : 'warning' })
      await load()
    } catch {
      sendNotification({ title: 'No se guardó', description: 'Verifica la conexión e intenta nuevamente.', backgroundColor: 'error' })
    } finally { setSaving(false) }
  }

  return (
    <CollapsibleSection
      title="Avisos por WhatsApp"
      icon="IconWhatsApp"
      density="compact"
      open={open}
      onOpenChange={setOpen}
      summary={last ? noticeView(last).label : undefined}
      actions={openSend ? <button type="button" className={styles.action} onClick={() => openSend(code)}>Enviar estado</button> : undefined}
    >
      <div className={styles.section}>
      {failed && <p className={styles.problem} role="alert">No pudimos cargar los avisos. <button type="button" className={styles.link} onClick={() => { void load() }}>Reintentar</button></p>}
      {!failed && history?.length === 0 && <p className={styles.muted}>Este pedido no tiene avisos.</p>}
      {history !== null && history.length > 0 && (
        <ActivityTimeline
          density="compact"
          label="Avisos de este pedido"
          items={history.map(notice => {
            const view = noticeView(notice)
            // Con motivo es un reintento: conserva su espera.
            const offersNow = sendNow && notice.reason === null && preview?.channel === 'CONNECTED'

            return {
              id: notice.id,
              icon: 'IconWhatsApp',
              tone: TIMELINE_TONE[view.tone],
              title: `${view.label} · ${notice.stageName}`,
              meta: [
                formatOrderDate(notice.processedAt ?? notice.createdAt), notice.origin === 'MANUAL' ? 'Manual' : 'Automático',
                notice.recipientTail ? `Terminado en ${notice.recipientTail}` : null, view.detail
              ].filter(Boolean).join(' · '),
              action: notice.status === 'PENDING' && (canSkip || offersNow)
                ? (
                  <span className={styles.undoActions}>
                    {offersNow && <button type="button" className={styles.action} aria-label={`Enviar ahora: ${notice.stageName}`} disabled={deciding} onClick={() => decide(notice, sendNow)}>Enviar ahora</button>}
                    {canSkip && <button type="button" className={styles.action} aria-label={`No avisar: ${notice.stageName}`} disabled={deciding} onClick={() => decide(notice, skip)}>No avisar</button>}
                  </span>
                )
                : undefined
            }
          })}
        />
      )}
      {preview?.hasClient && canOperation('setOrderNotificationOptOut') && (
        <div className={styles.optOut}>
          <ToggleSwitch size="small" successColor="green" checked={!preview.optedOut} disabled={saving} label="Este cliente recibe avisos de sus pedidos" onChange={checked => { void changeOptOut(!checked) }} />
        </div>
      )}
      </div>
    </CollapsibleSection>
  )
}
