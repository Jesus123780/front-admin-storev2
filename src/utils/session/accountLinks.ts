import { getAccessToken } from '../../../apollo/helpers/session-token'
import type { MyStoreItem } from '../access/storeQueries'
import { resolveBackendUrl } from '../network/resolveBackendUrl'
import type { SessionResponseData } from './buildSessionCookies'

/** Another account of the same person (proven when it was linked). */
export interface LinkedAccount {
  userId: string
  name: string
  email: string
  stores: MyStoreItem[]
}

interface ApiResponse<T> {
  success?: boolean
  data?: T
  error?: string
  code?: string
}

export class AccountLinkRequestError extends Error {
  constructor (message: string, readonly code?: string, readonly status?: number) {
    super(message)
    this.name = 'AccountLinkRequestError'
  }
}

const authUrl = (path: string): string =>
  `${resolveBackendUrl(process.env.NEXT_PUBLIC_URL_BACK_SERVER)}/api/auth${path}`

/**
 * Authenticated call with the current access token. Credentials are included
 * so the backend can rotate the HttpOnly refresh cookie on account switch.
 */
const request = async <T>(path: string, init: { method?: 'GET' | 'POST', body?: unknown } = {}): Promise<T> => {
  const token = getAccessToken()
  const response = await fetch(authUrl(path), {
    method: init.method ?? 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) })
  })

  const payload = await response.json().catch(() => null) as ApiResponse<T> | null
  if (!response.ok || payload?.success === false || payload?.data === undefined) {
    throw new AccountLinkRequestError(
      payload?.error ?? 'No fue posible completar la operación.',
      payload?.code,
      response.status
    )
  }
  return payload.data
}

export const fetchLinkedAccounts = async (): Promise<LinkedAccount[]> =>
  await request<LinkedAccount[]>('/links')

export const linkAccountWithGoogle = async (idToken: string): Promise<LinkedAccount> =>
  await request<LinkedAccount>('/links/google', { method: 'POST', body: { idToken } })

export const linkAccountWithPassword = async (email: string, password: string): Promise<LinkedAccount> =>
  await request<LinkedAccount>('/links/password', { method: 'POST', body: { email, password } })

export const unlinkAccount = async (userId: string): Promise<boolean> =>
  (await request<{ removed: boolean }>('/links/unlink', { method: 'POST', body: { userId } })).removed

/** Returns a regular login payload of the linked account (its own token). */
export const switchToLinkedAccount = async (userId: string, idStore?: string): Promise<SessionResponseData> =>
  await request<SessionResponseData>('/switch', { method: 'POST', body: { userId, idStore } })
