'use client'

import { useContext, useState } from 'react'

import { Context } from '@/context/Context'

import type { OrderNotice } from './graphql'
import { useOrderNoticesContext } from './useOrderNotices'

/** Respuestas con las que el aviso ya no se puede evitar. */
const SETTLED = new Set(['ALREADY_SENT', 'NOT_FOUND'])

/** «No avisar» de un aviso concreto. `skip` resuelve true si ya no hay nada que evitar; false si puede seguir pendiente y cabe reintentar. */
export function useSkipNotice () {
  const { cancelNotice } = useOrderNoticesContext()
  const { sendNotification } = useContext(Context)
  const [saving, setSaving] = useState(false)

  const skip = async (notice: OrderNotice): Promise<boolean> => {
    setSaving(true)
    try {
      const result = await cancelNotice(notice.id)
      sendNotification({ title: result.success ? 'No se avisará al cliente' : 'No se pudo evitar el aviso', description: result.success ? `${notice.pCodeRef} · ${notice.stageName}` : result.message, backgroundColor: result.success ? 'success' : 'warning' })

      return result.success || SETTLED.has(result.code ?? '')
    } catch {
      sendNotification({ title: 'No se pudo evitar el aviso', description: 'Verifica la conexión e intenta nuevamente.', backgroundColor: 'error' })

      return false
    } finally { setSaving(false) }
  }

  return { saving, skip }
}
