'use client'

import { AlertInfo } from 'pkg-components'

import { useAccess } from '../../../context/AccessContext'
import type { ChannelState } from './graphql'
import { CHANNEL_TEXT } from './model'
import styles from './styles.module.css'

/** Acceso a la conexión de WhatsApp, solo si ahí se arregla y el rol puede hacerlo. */
export function useChannelFix (channel: ChannelState | null) {
  const { canOperation } = useAccess()
  const canFix = channel !== null && !['CONNECTED', 'LOCKED', 'CONNECTING'].includes(channel) && canOperation('linkWhatsappSession')

  return canFix ? <a className={styles.link} href="/whatsapp">Configurar WhatsApp</a> : undefined
}

/** Por qué no están saliendo los avisos y a dónde ir. Conectado: no ocupa espacio. */
export function ChannelNotice ({ channel }: { channel: ChannelState | null }) {
  const fix = useChannelFix(channel)
  if (channel === null || channel === 'CONNECTED') { return null }
  const { label, detail } = CHANNEL_TEXT[channel]

  return <AlertInfo type="warning" size="sm" role="status" title={label} message={detail} actions={fix} />
}
