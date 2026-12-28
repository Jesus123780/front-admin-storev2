'use client'

import { useQuery } from '@apollo/client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Button, Icon } from 'pkg-components'
import { useEffect, useState } from 'react'

import { useAccess } from '../../context/AccessContext'
import { alertCopy, BACKUPS_PATH, isQuietAlert } from '../configuration/backups/backupState'
import { DATA_BACKUP_STATUS, type DataBackupStatus } from '../configuration/backups/queries'
import styles from './BackupNotice.module.css'

const POLL_MS = 10 * 60_000
const SNOOZE_MS = 7 * 24 * 60 * 60_000
/** Falta de segunda carpeta, o en el mismo disco: solo donde no interrumpe el trabajo. */
const QUIET_PATHS = ['/dashboard', '/configuration']

const snoozeKey = (idStore: string): string => `backup-notice-snooze:${idStore}`
const snoozedUntil = (idStore: string): number => {
  try { return Number(window.localStorage.getItem(snoozeKey(idStore))) || 0 } catch { return 0 }
}

/**
 * Aviso al propietario sobre las copias. Un fallo o un atraso se ve en todas las pantallas hasta que se resuelve; no
 * tener una segunda carpeta, o tenerla en el mismo disco, solo se recuerda en el inicio y la configuración, y se puede posponer una semana.
 */
export const BackupNotice = ({ idStore }: { idStore: string }) => {
  const pathname = usePathname() || '/'
  const { isOwner, ready } = useAccess()
  const { data } = useQuery<{ dataBackupStatus?: DataBackupStatus }>(DATA_BACKUP_STATUS, {
    skip: !idStore || !ready || !isOwner, fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first', pollInterval: POLL_MS
  })
  const [snoozed, setSnoozed] = useState(true)
  useEffect(() => { setSnoozed(snoozedUntil(idStore) > Date.now()) }, [idStore])

  const alert = data?.dataBackupStatus?.alert
  const copy = alert && alertCopy[alert]
  if (!isOwner || !copy || pathname === BACKUPS_PATH) {return null}
  const quiet = isQuietAlert(alert)
  if (quiet && (snoozed || !QUIET_PATHS.includes(pathname))) {return null}

  const snooze = (): void => {
    try { window.localStorage.setItem(snoozeKey(idStore), String(Date.now() + SNOOZE_MS)) } catch { /* Sin almacenamiento: vuelve al recargar. */ }
    setSnoozed(true)
  }

  return (
    <div className={`${styles.notice} ${quiet ? styles.quiet : ''}`} role='status'>
      <Icon color='currentColor' icon={quiet ? 'IconInfo' : 'IconWarning'} size={18} />
      <span className={styles.text}><strong>{copy.title}.</strong> {copy.message}</span>
      <Link className={styles.link} href={BACKUPS_PATH}>{quiet ? 'Elegir carpeta' : 'Revisar copias'}</Link>
      {quiet && <Button neutral onClick={snooze} size='small' type='button' width='auto'>Ahora no</Button>}
    </div>
  )
}
