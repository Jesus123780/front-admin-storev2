import type { ApolloError } from '@apollo/client'
import { getDateFormatter } from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

import type { DataBackupAlert, DataBackupStatus } from './queries'

/** Puente del preload (`window.posBackups`); solo existe en la aplicación de escritorio. */
export interface BackupFolderBridge { pickFolder: () => Promise<string | null> }

export const backupFolderBridge = (): BackupFolderBridge | undefined =>
  typeof window === 'undefined' ? undefined : (window as Window & { posBackups?: BackupFolderBridge }).posBackups

/** Puente del preload (`window.posLogs`): abre la carpeta de registros de este equipo; false si el sistema no pudo. */
export interface LogsFolderBridge { openFolder: () => Promise<boolean> }

export const logsFolderBridge = (): LogsFolderBridge | undefined =>
  typeof window === 'undefined' ? undefined : (window as Window & { posLogs?: LogsFolderBridge }).posLogs

export const BACKUPS_PATH = '/configuration/backups'

export const formatMoment = (iso: string | null): string =>
  getDateFormatter().formatDateIntl(iso, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }, { fallback: 'Nunca' })

export const formatSize = (bytes: number | null): string => {
  if (bytes === null) {return ''}
  const mb = bytes / (1024 * 1024)
  const [value, unit] = mb >= 1024 ? [mb / 1024, 'GB'] : [mb, 'MB']
  return `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(Math.max(value, 0.1))} ${unit}`
}

/** Recordatorios que no interrumpen el trabajo y se pueden posponer. */
export const isQuietAlert = (alert: DataBackupAlert): boolean => alert === 'NO_EXTERNAL' || alert === 'SAME_DISK'

/** Texto del aviso al propietario; null cuando no hay nada que decir. */
export const alertCopy: Record<DataBackupAlert, { title: string, message: string } | null> = {
  NONE: null,
  LOW_SPACE: { title: 'Queda poco espacio en el equipo principal', message: 'Si el disco se llena, no podrás registrar ventas ni hacer copias. Borra o mueve archivos personales; no toques la carpeta de datos de la aplicación.' },
  FAILED: { title: 'La última copia de seguridad falló', message: 'Tus ventas siguen guardándose, pero si este equipo se daña podrías perder lo más reciente.' },
  STALE: { title: 'Más de 48 horas sin copia de seguridad', message: 'Si el equipo se daña, se perdería lo registrado desde la última copia verificada.' },
  EXTERNAL_FAILED: { title: 'La copia en la segunda carpeta no está al día', message: 'La copia de este equipo sigue funcionando. Revisa que la memoria o la carpeta esté conectada.' },
  NO_EXTERNAL: { title: 'Tus copias están solo en este equipo', message: 'Si se daña o se lo roban, perderías los datos y las copias. Elige una memoria USB o una carpeta sincronizada.' },
  SAME_DISK: { title: 'La segunda copia está en el mismo disco', message: 'Si el disco se daña o se roban el equipo, perderías ambas, salvo que esa carpeta se sincronice con la nube. Una memoria USB te protege mejor.' }
}

export const localState = (status: DataBackupStatus): { label: string, tone: StatusTone } => {
  if (status.running) {return { label: 'Copia en curso', tone: 'progress' }}
  if (status.lastError) {return { label: 'Falló la última copia', tone: 'failed' }}
  if (status.alert === 'STALE') {return { label: 'Desactualizada', tone: 'review' }}
  return status.lastVerifiedAt ? { label: 'Verificada', tone: 'success' } : { label: 'Aún sin copias', tone: 'pending' }
}

export const externalState = ({ external, alert }: DataBackupStatus): { label: string, tone: StatusTone } => {
  if (!external) {return { label: 'Sin configurar', tone: 'pending' }}
  if (external.lastError) {return { label: 'Con problemas', tone: 'failed' }}
  if (!external.lastVerifiedAt) {return { label: 'Pendiente de copiar', tone: 'pending' }}
  if (alert !== 'EXTERNAL_FAILED' && external.sameDisk) {return { label: 'Copiada en este equipo', tone: 'review' }}
  return alert === 'EXTERNAL_FAILED' ? { label: 'Desactualizada', tone: 'review' } : { label: 'Verificada', tone: 'success' }
}

const READABLE_CODES = new Set(['BAD_USER_INPUT', 'CONFLICT', 'FORBIDDEN'])

/** Mensaje escrito para el comercio; nunca un error técnico. */
export const messageOf = (cause: unknown): string => {
  const error = cause as Partial<ApolloError> | null
  const first = error?.graphQLErrors?.[0]
  if (first?.message && READABLE_CODES.has(String(first.extensions?.code))) {return first.message}
  if (error?.networkError) {return 'No hay conexión con el equipo principal. Vuelve a intentarlo.'}
  return 'No pudimos completar la operación. Vuelve a intentarlo.'
}
