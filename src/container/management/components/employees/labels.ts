export const EMPLOYEE_STATUS_LABEL: Record<string, { label: string, color: 'success' | 'warning' | 'gray' | 'error' }> = {
  INVITED: { label: 'Invitado', color: 'warning' },
  ACTIVE: { label: 'Activo', color: 'success' },
  SUSPENDED: { label: 'Suspendido', color: 'gray' },
  REVOKED: { label: 'Revocado', color: 'error' }
}

export const INVITATION_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pendiente',
  SENT: 'Enviada',
  FAILED: 'No enviada',
  ACCEPTED: 'Aceptada',
  REVOKED: 'Revocada',
  EXPIRED: 'Vencida'
}

export const CHANNEL_LABEL: Record<string, string> = {
  EMAIL: 'Correo',
  WHATSAPP: 'WhatsApp'
}

export const SENDER_LABEL: Record<string, string> = {
  USER: 'Mi WhatsApp',
  STORE: 'WhatsApp del comercio',
  SYSTEM: 'Venty'
}

export const SESSION_STATUS_LABEL: Record<string, string> = {
  ready: 'Conectado',
  qr_pending: 'Esperando escaneo',
  authenticated: 'Conectando…',
  connecting: 'Conectando…',
  disconnected: 'Desconectado',
  unavailable: 'Servicio no disponible'
}

export const errorMessage = (error: unknown, fallback = 'No fue posible completar la operación.'): string => {
  const graphQLErrors = (error as { graphQLErrors?: Array<{ message?: string }> })?.graphQLErrors
  return graphQLErrors?.[0]?.message ?? (error instanceof Error ? error.message : fallback)
}

export const formatDateTime = (value?: string | null): string => {
  if (!value) {return '—'}
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {return '—'}
  return new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' }).format(date)
}
