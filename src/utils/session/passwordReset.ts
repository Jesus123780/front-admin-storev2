import { fetchJson } from 'npm-pkg-hook'

import { resolveBackendUrl } from '../network/resolveBackendUrl'

interface ApiResponse {
  success?: boolean
  valid?: boolean
  message?: string
  error?: string
}

const post = async (path: string, body: Record<string, unknown>): Promise<ApiResponse> => {
  const BACKEND_URL = resolveBackendUrl(process.env.NEXT_PUBLIC_URL_BACK_SERVER)
  if (!BACKEND_URL) {throw new Error('Backend URL is not configured')}

  return await fetchJson(`${BACKEND_URL}/api/auth/password/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Reset revokes sessions; the backend also clears the refresh cookie.
    credentials: 'include',
    body: JSON.stringify(body)
  }).catch((error: unknown) => {
    const payload = (error as { data?: ApiResponse })?.data
    throw new Error(payload?.error ?? 'No pudimos procesar la solicitud. Inténtalo de nuevo.')
  }) as ApiResponse
}

/** Always resolves with the same generic message (no account enumeration). */
export const requestPasswordReset = async (email: string, next?: string | null): Promise<string> => {
  const response = await post('forgot', { email: email.trim().toLowerCase(), next: next ?? undefined })
  return response.message ?? 'Si el correo está registrado, te enviamos un enlace.'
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
