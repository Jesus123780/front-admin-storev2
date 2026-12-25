'use client'

import { Icon } from 'pkg-components'
import {
 useContext, useEffect, useState
} from 'react'

import { Context } from '@/context/Context'

import styles from './styles.module.css'
import { useOrderNoticesContext } from './useOrderNotices'

/** Tras mover un pedido: informa que se avisará y permite evitarlo. No bloquea ni pide confirmar. */
export function UndoNoticeBar () {
  const { undoable, cancelNotice, dismissUndoable } = useOrderNoticesContext()
  const { sendNotification } = useContext(Context)
  const [saving, setSaving] = useState(false)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!undoable) { return undefined }
    const tick = () => setSeconds(Math.max(1, Math.ceil((undoable.until - Date.now()) / 1000)))
    tick()
    const timer = window.setInterval(tick, 1000)

    return () => window.clearInterval(timer)
  }, [undoable])
  if (!undoable) { return null }
  const { notice } = undoable

  const skip = async () => {
    setSaving(true)
    try {
      const result = await cancelNotice(notice.id)
      sendNotification({ title: result.success ? 'No se avisará al cliente' : 'No se pudo evitar el aviso', description: result.success ? `${notice.pCodeRef} · ${notice.stageName}` : result.message, backgroundColor: result.success ? 'success' : 'warning' })
    } catch {
      sendNotification({ title: 'No se pudo evitar el aviso', description: 'Verifica la conexión e intenta nuevamente.', backgroundColor: 'error' })
    } finally {
      setSaving(false)
      dismissUndoable()
    }
  }

  return (
    <div className={styles.undo}>
      <span className={styles.undoIcon} aria-hidden="true"><Icon icon="IconWhatsApp" size={18} color="currentColor" /></span>
      <span className={styles.undoText} role="status">
        <strong>Avisaremos al cliente</strong>
        <span>{notice.pCodeRef} · {notice.stageName}</span>
      </span>
      <span className={styles.undoTime} aria-hidden="true">{seconds} s</span>
      <button type="button" className={styles.undoAction} disabled={saving} onClick={() => { void skip() }}>No avisar</button>
    </div>
  )
}
