import {
 type CategorySort, type CategorySortField, getDateFormatter 
} from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

type CategoryDate = string | number | Date | null

export interface Category {
  carProId: string
  idStore?: string | null
  id?: string | null
  pName?: string | null
  ProDescription?: string | null
  ProImage?: string | null
  pState?: number | null
  /** Productos activos de la categoría. */
  productCount?: number | null
  createdAt?: CategoryDate
  updatedAt?: CategoryDate
}

export type StatusFilter = 'all' | 'active' | 'inactive' | 'archived'

/** Valor de pState que pide cada pestaña; «Todas» no incluye las archivadas. */
export const STATUS_STATE: Record<StatusFilter, number | undefined> = { all: undefined, active: 1, inactive: 0, archived: -1 }

export const ARCHIVED_STATE = -1

const STATUS_TAG: Record<number, { tone: StatusTone, label: string }> = {
  1: { tone: 'success', label: 'Activa' },
  0: { tone: 'review', label: 'Inactiva' },
  [ARCHIVED_STATE]: { tone: 'expired', label: 'Archivada' }
}

export const statusTag = (state?: number | null) => STATUS_TAG[Number(state)] ?? { tone: 'expired' as const, label: 'Sin estado' }

export const categoryName = (category: Category): string => category.pName?.trim() || 'Sin nombre'

export const productsLabel = (count: number): string => count === 1 ? 'producto' : 'productos'

// Orden

/** Sin criterios el servidor pone primero las más recientes. */
export const DEFAULT_SORT = 'CREATED:DESC'

export const SORT_OPTIONS: ReadonlyArray<{ value: string, label: string }> = [
  { value: DEFAULT_SORT, label: 'Más recientes' },
  { value: 'CREATED:ASC', label: 'Más antiguas' },
  { value: 'NAME:ASC', label: 'Nombre (A–Z)' },
  { value: 'NAME:DESC', label: 'Nombre (Z–A)' },
  { value: 'UPDATED:DESC', label: 'Últimos cambios' },
  { value: 'UPDATED:ASC', label: 'Sin cambios hace más tiempo' },
  { value: 'STATE:DESC', label: 'Activas primero' },
  { value: 'STATE:ASC', label: 'Inactivas primero' }
]

export const sortValue = ({ field, direction }: CategorySort): string => `${field}:${direction}`

export const toSort = (value: string): CategorySort => {
  const [field, direction] = value.split(':')
  return { field: field as CategorySortField, direction: direction as CategorySort['direction'] }
}

// Fechas

const timestampOf = (value?: CategoryDate): number | null => {
  if (value === null || value === undefined || value === '') {return null}
  const numeric = typeof value === 'number' || (typeof value === 'string' && /^\d{10,13}$/.test(value))
  const raw = value instanceof Date ? value.getTime() : numeric ? Number(value) : Date.parse(String(value))
  if (!Number.isFinite(raw)) {return null}
  return numeric && Math.abs(raw) < 100_000_000_000 ? raw * 1000 : raw
}

export const formatDate = (value?: CategoryDate): string => {
  const timestamp = timestampOf(value)
  return timestamp === null ? '—' : getDateFormatter().formatDate(timestamp)
}

export const formatDateTime = (value?: CategoryDate): string => {
  const timestamp = timestampOf(value)
  if (timestamp === null) {return '—'}
  const time = getDateFormatter().formatDateIntl(timestamp, { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${formatDate(value)} ${time}`
}

// Errores

/** Con `errorPolicy: 'all'` el rechazo por permisos llega en `errors`, no como excepción. */
export const isForbidden = (errors?: ReadonlyArray<{ extensions?: Record<string, unknown> }>): boolean =>
  errors?.some(item => item.extensions?.code === 'FORBIDDEN') === true

// Formulario

export interface CategoryValues { name: string, description: string }

export const cleanValues = ({ name, description }: CategoryValues): CategoryValues =>
  ({ name: name.trim().replace(/\s+/g, ' '), description: description.trim() })

/** Mismos límites que el servidor. Vacío: el campo es válido. */
export const validateValues = (values: CategoryValues): CategoryValues => {
  const { name, description } = cleanValues(values)
  return {
    name: name === '' ? 'Escribe el nombre de la categoría.' : name.length < 2 || name.length > 120 ? 'El nombre debe tener entre 2 y 120 caracteres.' : '',
    description: description.length > 1000 ? 'La descripción no puede superar los 1000 caracteres.' : ''
  }
}
