import { fetchJson } from 'npm-pkg-hook'

import { backendBaseUrl } from '../network/backendUrl'

interface ApiResponse {
  success?: boolean
  valid?: boolean
  message?: string
  error?: string
}

export const TOO_MANY_ATTEMPTS = 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
const GENERIC_ERROR = 'No pudimos procesar la solicitud. Inténtalo de nuevo.'

/**
 * Mensaje para el usuario a partir del error de fetchJson. `message` solo se
 * usa si respondió el servidor: en fallos de red trae texto técnico del navegador.
 */
export const errorMessage = (error: unknown): string => {
  const { data, response } = (error ?? {}) as { data?: ApiResponse, response?: { status?: number } }
  const status = response?.status
  if (status === 429) {return TOO_MANY_ATTEMPTS}
  if (typeof status !== 'number') {return GENERIC_ERROR}
  return data?.error ?? data?.message ?? GENERIC_ERROR
}

const post = async (path: string, body: Record<string, unknown>): Promise<ApiResponse> => {
  const BACKEND_URL = backendBaseUrl()
  if (!BACKEND_URL) {throw new Error('Backend URL is not configured')}

  return await fetchJson(`${BACKEND_URL}/api/auth/password/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Reset revokes sessions; the backend also clears the refresh cookie.
    credentials: 'include',
    body: JSON.stringify(body)
  }).catch((error: unknown) => {
    throw new Error(errorMessage(error))
  }) as ApiResponse
}

/** Same answer for every address (no account enumeration). Rejects, saying what to do, when no mail can be sent. */
export const requestPasswordReset = async (email: string, next?: string | null): Promise<string> => {
  const response = await post('forgot', { email: email.trim().toLowerCase(), next: next ?? undefined })
  return response.message ?? 'Si el correo está registrado, recibirás un enlace.'
}

export const checkResetToken = async (token: string): Promise<boolean> => {
  const response = await post('reset/check', { token }).catch(() => ({ valid: false }))
  return response.valid === true
}

export const resetPassword = async (token: string, password: string): Promise<void> => {
  const response = await post('reset', { token, password })
  if (!response.success) {throw new Error(response.error ?? 'No fue posible actualizar la contraseña.')}
}

export const MIN_PASSWORD_LENGTH = 8

/* ---------- Recuperación por WhatsApp (mientras no haya proveedor de correo) ---------- */

export interface RecoveryOptions {
  email: boolean
  whatsapp: boolean
}

/** Canales que el backend puede atender; ante error se asume solo WhatsApp. */
export const fetchRecoveryOptions = async (): Promise<RecoveryOptions> => {
  const BACKEND_URL = backendBaseUrl()
  const fallback = { email: false, whatsapp: true }
  if (!BACKEND_URL) {return fallback}
  try {
    const response = await fetchJson(`${BACKEND_URL}/api/auth/password/recovery-options`, { method: 'GET' }) as Partial<RecoveryOptions>
    return { email: response.email === true, whatsapp: response.whatsapp !== false }
  } catch {
    return fallback
  }
}

export type StartRecoveryResponse =
  | { status: 'CODE_SENT', challenge: string, maskedPhone: string, storeName: string, expiresAt: string, sendsLeft?: number, attemptsLeft?: number }
  | { status: 'NOT_MATCHED' }
  | { status: 'TOO_MANY_REQUESTS', retryAfterMinutes?: number }
  | { status: 'SUSPENDED' | 'INVITED' | 'REVOKED' | 'NO_SENDER' | 'SEND_FAILED' | 'RATE_LIMITED', storeName: string }

export type VerifyRecoveryResponse =
  | { status: 'VERIFIED', resetToken: string, expiresAt: string }
  | { status: 'INVALID_CODE', attemptsLeft: number }
  | { status: 'EXPIRED' | 'LOCKED' }

export const startWhatsappRecovery = async (email: string, phone: string): Promise<StartRecoveryResponse> =>
  await post('whatsapp/start', { email: email.trim().toLowerCase(), phone }) as unknown as StartRecoveryResponse

export const verifyWhatsappRecovery = async (challenge: string, code: string): Promise<VerifyRecoveryResponse> =>
  await post('whatsapp/verify', { challenge, code }) as unknown as VerifyRecoveryResponse
