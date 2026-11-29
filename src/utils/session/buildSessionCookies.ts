import { encryptSession } from 'npm-pkg-hook'

export const SESSION_COOKIE_NAME =
  process.env.NEXT_PUBLIC_SESSION_NAME || 'session_name'

export interface SessionResponseData {
  user?: { id?: unknown } | null
  token?: unknown
  refreshToken?: unknown
  store?: { idStore?: unknown, [key: string]: unknown } | null
  [key: string]: unknown
}

const normalize = (value: unknown): string => {
  if (typeof value === 'string') {return value.trim()}
  if (typeof value === 'number' && Number.isFinite(value)) {return String(value)}
  return ''
}

/**
 * Cookies that establish the admin session after a successful login
 * (`/api/auth` or `/api/auth/password`). Saved in one operation to avoid
 * partial session state; empty values clear stale store identifiers.
 */
export const buildSessionCookies = (
  responseData: SessionResponseData | null | undefined
): { cookies: Array<{ name: string, value: string }>, storeId: string } => {
  const token = normalize(responseData?.token)
  const userId = normalize(responseData?.user?.id)

  if (!responseData?.user || !token || !userId) {
    throw new Error('Invalid login response structure')
  }

  const storeId = normalize(responseData?.store?.idStore)
  const encryptedData = encryptSession(JSON.stringify(responseData))

  if (!encryptedData) {
    throw new Error('No fue posible preparar la sesión del usuario.')
  }

  return {
    storeId,
    cookies: [
      { name: 'restaurant', value: storeId },
      { name: 'merchant', value: storeId },
      { name: 'usuario', value: userId },
      { name: 'session', value: token },
      { name: 'refreshToken', value: normalize(responseData?.refreshToken) },
      { name: SESSION_COOKIE_NAME, value: encryptedData }
    ]
  }
}
