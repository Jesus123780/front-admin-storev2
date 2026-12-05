/** Estados de la vista de clientes. Cada uno tiene su propia ruta (navegación directa, recarga, atrás/adelante). */
export const CLIENT_STATUSES = ['active', 'inactive'] as const

export type ClientRouteStatus = typeof CLIENT_STATUSES[number]

export const CLIENTS_ROUTE = '/clients'

export const DEFAULT_CLIENT_STATUS: ClientRouteStatus = 'active'

export const isClientRouteStatus = (value: unknown): value is ClientRouteStatus =>
  typeof value === 'string' && (CLIENT_STATUSES as readonly string[]).includes(value)

/** Ruta canónica de un estado: /clients/active | /clients/inactive. */
export const clientsPath = (status: ClientRouteStatus): string => `${CLIENTS_ROUTE}/${status}`

/** Devuelve el estado del segmento de ruta o null si no es válido. */
export const parseClientRouteStatus = (value: string | null | undefined): ClientRouteStatus | null =>
  isClientRouteStatus(value) ? value : null
