'use client'

import { AlertInfo } from 'pkg-components'

import { useAccess } from '../../../context/AccessContext'
import type { ChannelState } from './graphql'
import { CHANNEL_TEXT } from './model'
import styles from './styles.module.css'

/** Por qué no están saliendo los avisos y a dónde ir. Conectado: no ocupa espacio. */
export function ChannelNotice ({ channel }: { channel: ChannelState | null }) {
  const { canOperation } = useAccess()
  if (channel === null || channel === 'CONNECTED') { return null }
  const { label, detail } = CHANNEL_TEXT[channel]
  const canFix = channel !== 'LOCKED' && channel !== 'CONNECTING' && canOperation('linkWhatsappSession')

  return (
    <AlertInfo
      type="warning"
      size="sm"
      role="status"
      title={label}
      message={detail}
      actions={canFix ? <a className={styles.link} href="/whatsapp">Configurar WhatsApp</a> : undefined}
    />
  )
}
