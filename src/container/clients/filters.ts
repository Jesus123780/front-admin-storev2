import type { ClientSort } from 'npm-pkg-hook'

export const CLIENT_PAGE_SIZE = 30

export const CLIENT_SORT_OPTIONS: Array<{ value: ClientSort, name: string }> = [
  { value: 'newest', name: 'Más recientes' },
  { value: 'oldest', name: 'Más antiguos' },
  { value: 'name', name: 'Nombre (A-Z)' }
]

/** Filtro por fecha de registro (createdAt). "all" es el predeterminado. */
export type ClientDateFilter = 'all' | 'today' | 'last7' | 'last30' | 'thisMonth' | 'custom'

export const CLIENT_DATE_FILTER_OPTIONS: Array<{ value: ClientDateFilter, name: string }> = [
  { value: 'all', name: 'Todas las fechas' },
  { value: 'today', name: 'Registrados hoy' },
  { value: 'last7', name: 'Últimos 7 días' },
  { value: 'last30', name: 'Últimos 30 días' },
  { value: 'thisMonth', name: 'Este mes' },
  { value: 'custom', name: 'Rango personalizado' }
]

export interface ClientDateRange {
  /** Día inicial inclusive, formato yyyy-mm-dd (calendario local). */
  start: string
  /** Día final inclusive, formato yyyy-mm-dd. */
  end: string
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** Formatea una fecha local como yyyy-mm-dd (sin desfase UTC). */
export const toCalendarDay = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/**
 * Convierte el filtro de fecha en un rango inclusive de días locales.
 * Devuelve null para "Todas las fechas" (sin filtro en backend).
 */
export const resolveClientDateRange = (
  filter: ClientDateFilter,
  custom: ClientDateRange | null,
  now: Date = new Date()
): ClientDateRange | null => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const daysAgo = (days: number): Date => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days)

  switch (filter) {
    case 'today':
      return { start: toCalendarDay(today), end: toCalendarDay(today) }
    case 'last7':
      return { start: toCalendarDay(daysAgo(6)), end: toCalendarDay(today) }
    case 'last30':
      return { start: toCalendarDay(daysAgo(29)), end: toCalendarDay(today) }
    case 'thisMonth':
      return { start: toCalendarDay(new Date(today.getFullYear(), today.getMonth(), 1)), end: toCalendarDay(today) }
    case 'custom':
      return custom
    default:
      return null
  }
}

/**
 * Elementos de paginación: páginas cercanas a la actual, primera y última, separadores "…".
 */
export const buildPaginationItems = (current: number, total: number): Array<number | string> => {
  if (total <= 7) {return Array.from({ length: Math.max(total, 1) }, (_, index) => index + 1)}
  const items: Array<number | string> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) {items.push('…')}
  for (let page = start; page <= end; page += 1) {items.push(page)}
  if (end < total - 1) {items.push('…')}
  items.push(total)
  return items
}

/**
 * Límites ISO en hora local para el backend: inicio del primer día y fin del último.
 */
export const toDateBoundaries = (range: ClientDateRange): { fromDate: string, toDate: string } => {
  const [sy, sm, sd] = range.start.split('-').map(Number)
  const [ey, em, ed] = range.end.split('-').map(Number)
  return {
    fromDate: new Date(sy, sm - 1, sd, 0, 0, 0, 0).toISOString(),
    toDate: new Date(ey, em - 1, ed, 23, 59, 59, 999).toISOString()
  }
}

/** Valida un rango personalizado: ambos días presentes y en orden. */
export const isValidClientDateRange = (range: ClientDateRange | null): boolean =>
  !!range && range.start !== '' && range.end !== '' && range.start <= range.end
