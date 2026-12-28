import { gql } from '@apollo/client'

export type DataBackupAlert = 'NONE' | 'LOW_SPACE' | 'FAILED' | 'STALE' | 'EXTERNAL_FAILED' | 'NO_EXTERNAL' | 'SAME_DISK'

export interface DataBackupStatus {
  supported: boolean
  /** La petición sale del equipo principal: el único que puede cambiar la carpeta o iniciar una copia. */
  isMainComputer: boolean
  running: boolean
  alert: DataBackupAlert
  lastVerifiedAt: string | null
  lastVerifiedBytes: number | null
  lastAttemptAt: string | null
  lastError: string | null
  copies: number
  /** Espacio libre en el disco de la base; null si no se pudo leer. */
  freeBytes: number | null
  localFolder: string | null
  external: {
    path: string | null
    sameDisk: boolean
    configuredAt: string
    /** Quién eligió la carpeta; null si la cuenta ya no existe o no tiene nombre. */
    configuredBy: string | null
    lastVerifiedAt: string | null
    lastAttemptAt: string | null
    lastError: string | null
  } | null
}

const FIELDS = gql`
  fragment DataBackupFields on DataBackupStatus {
    supported isMainComputer running alert lastVerifiedAt lastVerifiedBytes lastAttemptAt lastError copies freeBytes localFolder
    external { path sameDisk configuredAt configuredBy lastVerifiedAt lastAttemptAt lastError }
  }
`

export const DATA_BACKUP_STATUS = gql`
  query DataBackupStatus { dataBackupStatus { ...DataBackupFields } }
  ${FIELDS}
`

export const START_DATA_BACKUP = gql`
  mutation StartDataBackup { startDataBackup { ...DataBackupFields } }
  ${FIELDS}
`

export const SET_DATA_BACKUP_FOLDER = gql`
  mutation SetDataBackupFolder($path: String!) { setDataBackupFolder(path: $path) { ...DataBackupFields } }
  ${FIELDS}
`

export const REMOVE_DATA_BACKUP_FOLDER = gql`
  mutation RemoveDataBackupFolder { removeDataBackupFolder { ...DataBackupFields } }
  ${FIELDS}
`
