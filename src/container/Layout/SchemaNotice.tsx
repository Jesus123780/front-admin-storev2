'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from 'pkg-components'
import { useEffect, useState } from 'react'

import { useAccess } from '../../context/AccessContext'
import { backendBaseUrl } from '../../utils/network/backendUrl'
import { BACKUPS_PATH } from '../configuration/backups/backupState'
import styles from './BackupNotice.module.css'

const POLL_MS = 10 * 60_000

/** null = no se pudo leer la salud del backend (sin conexión, o un dispositivo de la red local, donde la ruta no existe). */
const readSchema = async (signal: AbortSignal): Promise<'ok' | 'failed' | null> => {
  const base = backendBaseUrl()
  if (!base) {return null}
  try {
    const response = await fetch(`${base}/api/runtime/health`, { cache: 'no-store', signal })
    if (!response.ok) {return null}
    const { schema } = await response.json() as { schema?: unknown }
    return schema === 'ok' || schema === 'failed' ? schema : null
  } catch {
    return null
  }
}

/** Aviso fijo, sin posponer, mientras el backend diga que una actualización de la base no terminó. */
export const SchemaNotice = () => {
  const { isOwner } = useAccess()
  const pathname = usePathname()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const check = async (): Promise<void> => {
      const schema = await readSchema(controller.signal)
      // Una lectura fallida ni crea el aviso ni borra el que ya se confirmó.
      if (schema !== null && !controller.signal.aborted) {setFailed(schema === 'failed')}
    }
    void check()
    const timer = setInterval(() => { void check() }, POLL_MS)
    return () => { clearInterval(timer); controller.abort() }
  }, [])

  if (!failed) {return null}
  return (
    <div className={styles.notice} role='alert'>
      <Icon color='currentColor' icon='IconWarning' size={18} />
      <span className={styles.text}><strong>Una actualización de la base no terminó.</strong> Haz una copia y escribe a soporte antes de seguir.</span>
      {isOwner && pathname !== BACKUPS_PATH && <Link className={styles.link} href={BACKUPS_PATH}>Hacer copia</Link>}
    </div>
  )
}
