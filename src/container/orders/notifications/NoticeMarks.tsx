'use client'

import { Icon } from 'pkg-components'

import { cardNotice } from './model'
import styles from './styles.module.css'
import { useOrderNoticesContext } from './useOrderNotices'

/** Único indicador del aviso en la tarjeta o fila. */
export function NoticeBadge ({ code, columnId }: { code: string, columnId: string | null | undefined }) {
  const { noticeOf } = useOrderNoticesContext()
  const view = cardNotice(noticeOf(code), columnId)
  if (!view) { return null }
  const text = [view.label, view.detail].filter(Boolean).join('. ')

  return (
    <span className={styles.badge} data-tone={view.tone} title={text} role="img" aria-label={text}>
      <Icon icon="IconWhatsApp" size={14} color="currentColor" />
    </span>
  )
}

/** Marca de la columna que avisa al cliente; abre su configuración si el rol puede. */
export function StageNoticeMark ({ statusId, title, onOpen }: { statusId: string, title: string, onOpen?: () => void }) {
  const { settings, channel } = useOrderNoticesContext()
  if (!settings?.enabled || !settings.stages.some(stage => stage.statusId === statusId && stage.enabled)) { return null }
  const waiting = channel !== null && channel !== 'CONNECTED'
  const label = `${title}: avisa al cliente por WhatsApp${waiting ? ' (WhatsApp no está conectado)' : ''}`
  const icon = <Icon icon="IconWhatsApp" size={14} color="currentColor" />

  return onOpen
    ? <button type="button" className={styles.stageMark} data-waiting={waiting} onClick={onOpen} aria-label={`${label}. Configurar`} title={label}>{icon}</button>
    : <span className={styles.stageMark} data-waiting={waiting} role="img" aria-label={label} title={label}>{icon}</span>
}
