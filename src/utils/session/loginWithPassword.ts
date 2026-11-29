import { fetchJson } from 'npm-pkg-hook'

import { resolveBackendUrl } from '../network/resolveBackendUrl'
import { buildSessionCookies, type SessionResponseData } from './buildSessionCookies'

interface PasswordLoginResponse {
  success?: boolean
  error?: string
  data?: SessionResponseData
}

/**
 * Email + password login (`POST /api/auth/password`, verifies the hash).
 * Returns the cookies that establish the session; the caller saves them
 * with `useSetSession` and navigates.
 */
export const loginWithPassword = async ({
  email,
  password,
  idStore
}: {
  email: string
  password: string
  idStore?: string | null
}) => {
  const BACKEND_URL = resolveBackendUrl(process.env.NEXT_PUBLIC_URL_BACK_SERVER)
  if (!BACKEND_URL) {throw new Error('Backend URL is not configured')}

  const response = await fetchJson(`${BACKEND_URL}/api/auth/password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email: email.trim().toLowerCase(), password, idStore: idStore ?? undefined })
  }).catch((error: unknown) => {
    const payload = (error as { data?: PasswordLoginResponse })?.data
    throw new Error(payload?.error ?? 'Correo o contraseña incorrectos.')
  }) as PasswordLoginResponse

  if (!response?.success || !response.data) {
    throw new Error(response?.error ?? 'Correo o contraseña incorrectos.')
  }

  return buildSessionCookies(response.data)
}
