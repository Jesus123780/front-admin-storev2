import { getDateFormatter } from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

import { BRAND_NAME } from '@/utils/brand'
export const EMPLOYEE_STATUS_LABEL: Record<string, { label: string, tone: StatusTone }> = {
  INVITED: { label: 'Invitado', tone: 'pending' },
  ACTIVE: { label: 'Activo', tone: 'success' },
  SUSPENDED: { label: 'Suspendido', tone: 'review' },
  REVOKED: { label: 'Revocado', tone: 'failed' }
}

export const INVITATION_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pendiente',
  SENT: 'Enviada',
  FAILED: 'No enviada',
  ACCEPTED: 'Aceptada',
  REVOKED: 'Revocada',
  EXPIRED: 'Vencida'
}

export const INVITATION_STATUS_TONE: Record<string, StatusTone> = {
  PENDING: 'pending',
  SENT: 'submitted',
  FAILED: 'failed',
  ACCEPTED: 'success',
  REVOKED: 'expired',
  EXPIRED: 'expired'
}

export const CHANNEL_LABEL: Record<string, string> = {
  EMAIL: 'Correo',
  WHATSAPP: 'WhatsApp'
}

export const SENDER_LABEL: Record<string, string> = {
  USER: 'Mi WhatsApp',
  STORE: 'WhatsApp del comercio',
  SYSTEM: BRAND_NAME
}

// Shared with the WhatsApp dashboard; kept here as re-exports for existing imports.
export {
  SESSION_PHASE_VIEW, SESSION_STATUS_LABEL, SESSION_STATUS_TONE, sessionStatusView
} from '@/utils/whatsapp/sessionStatus'

export const errorMessage = (error: unknown, fallback = 'No fue posible completar la operación.'): string => {
  const graphQLErrors = (error as { graphQLErrors?: Array<{ message?: string }> })?.graphQLErrors
  return graphQLErrors?.[0]?.message ?? (error instanceof Error ? error.message : fallback)
}

export const formatDateTime = (value?: string | null): string => {
  return getDateFormatter().formatDateTime(value, { fallback: '—' })
}
