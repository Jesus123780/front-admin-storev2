'use client'

import { useApolloClient } from '@apollo/client'
import {
 ActivityTimeline, CollapsibleSection, ToggleSwitch 
} from 'pkg-components'
import {
 useCallback, useContext, useEffect, useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../context/AccessContext'
import { formatOrderDate } from '../utils/orders'
import {
 NOTICE_HISTORY, NOTICE_PREVIEW, type NoticePayload, type NoticePreview, type OrderNotice, SET_NOTICE_OPT_OUT
} from './graphql'
import { noticeView } from './model'
import styles from './styles.module.css'
import { useOrderNoticesContext } from './useOrderNotices'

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

  const load = useCallback(async () => {
    if (!available || !open) { return }
    try {
      const options = { variables: { pCodeRef: code }, fetchPolicy: 'no-cache' as const }
      const [rows, detail] = await Promise.all([
        client.query<{ orderNotificationHistory: OrderNotice[] }>({ query: NOTICE_HISTORY, ...options }),
        client.query<{ orderNotificationPreview: NoticePreview | null }>({ query: NOTICE_PREVIEW, ...options })
      ])
      setHistory(rows.data.orderNotificationHistory)
      setPreview(detail.data.orderNotificationPreview)
      setFailed(false)
    } catch { setFailed(true) }
  }, [available, client, code, open])
  useEffect(() => { void load() }, [load, version])
  if (!available) { return null }

  const last = noticeOf(code)

  const changeOptOut = async (optedOut: boolean) => {
    setSaving(true)
    try {
      const { data } = await client.mutate<{ setOrderNotificationOptOut: NoticePayload }>({ mutation: SET_NOTICE_OPT_OUT, variables: { pCodeRef: code, optedOut } })
      const result = data!.setOrderNotificationOptOut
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

            return {
              id: notice.id,
              icon: 'IconWhatsApp',
              tone: TIMELINE_TONE[view.tone],
              title: `${view.label} · ${notice.stageName}`,
              meta: [
                formatOrderDate(notice.processedAt ?? notice.createdAt), notice.origin === 'MANUAL' ? 'Manual' : 'Automático',
                notice.recipientTail ? `Terminado en ${notice.recipientTail}` : null, view.detail
              ].filter(Boolean).join(' · ')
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
