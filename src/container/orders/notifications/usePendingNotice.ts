'use client'

import { useContext, useState } from 'react'

import { Context } from '@/context/Context'

import { noticeLink } from '../../../utils/routes/noticeLinks'
import type { NoticePayload, OrderNotice } from './graphql'
import { useOrderNoticesContext } from './useOrderNotices'

/** Respuestas con las que el aviso ya no está por enviar. */
const SETTLED = new Set(['ALREADY_SENT', 'NOT_FOUND', 'NOT_PENDING'])
const SKIP = { done: 'No se avisará al cliente', failed: 'No se pudo evitar el aviso' }
const SEND = { done: 'Enviando el aviso', failed: 'No se pudo enviar ahora' }

/**
 * Decisiones sobre un aviso por enviar: evitarlo o no esperar su margen. Resuelven true si ya no hay
 * nada que decidir; false si puede seguir pendiente y cabe reintentar.
 */
export function usePendingNotice () {
  const { cancelNotice, sendNoticeNow, refreshChannel } = useOrderNoticesContext()
  const { sendNotification } = useContext(Context)
  const [saving, setSaving] = useState(false)

  const run = async (notice: OrderNotice, action: (id: string) => Promise<NoticePayload>, title: typeof SKIP): Promise<boolean> => {
    setSaving(true)
    try {
      const result = await action(notice.id)
      sendNotification({ title: result.success ? title.done : title.failed, description: result.success ? `${notice.pCodeRef} · ${notice.stageName}` : result.message, link: result.success ? { ...noticeLink.sale(notice.pCodeRef), text: notice.pCodeRef } : null, backgroundColor: result.success ? 'success' : 'warning' })

      // El estado que se mostraba ya no era cierto.
      if (result.code === 'CHANNEL_NOT_READY') { void refreshChannel() }

      return result.success || SETTLED.has(result.code ?? '')
    } catch {
      sendNotification({ title: title.failed, description: 'Verifica la conexión e intenta nuevamente.', backgroundColor: 'error' })

      return false
    } finally { setSaving(false) }
  }

  return {
    saving,
    skip: (notice: OrderNotice) => run(notice, cancelNotice, SKIP),
    /** Absent: el rol no puede adelantar avisos. */
    sendNow: sendNoticeNow && ((notice: OrderNotice) => run(notice, sendNoticeNow, SEND))
  }
}
