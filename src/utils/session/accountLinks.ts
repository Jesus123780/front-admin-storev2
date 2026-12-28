import {
  getAccessToken, refreshSession, shouldProactivelyRefresh
} from '../../../apollo/helpers/session-token'
import type { MyStoreItem } from '../access/storeQueries'
import { backendBaseUrl } from '../network/backendUrl'
import type { SessionResponseData } from './buildSessionCookies'

/** Another account of the same person (proven when it was linked). */
export interface LinkedAccount {
  userId: string
  name: string
  email: string
  stores: MyStoreItem[]
  /** When the link was created or renewed (ISO). */
  linkedAt?: string | null
  /** When it expires; after that it must be linked again (ISO). */
  expiresAt?: string | null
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
  `${backendBaseUrl()}/api/auth${path}`

/** 401s that mean "the session token is no longer valid" (refresh and retry). */
const SESSION_401_CODES = new Set([undefined, 'NOT_LINKED'])

const send = async <T>(path: string, init: { method?: 'GET' | 'POST', body?: unknown, signal?: AbortSignal }) => {
  const token = getAccessToken()
  const response = await fetch(authUrl(path), {
    method: init.method ?? 'GET',
    credentials: 'include',
    cache: 'no-store',
    signal: init.signal,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) })
  })
  const payload = await response.json().catch(() => null) as ApiResponse<T> | null
  return { response, payload }
}

/**
 * Authenticated call with the current access token. Access tokens are
 * short-lived: refresh first when close to expiry and retry once when the
 * backend says the session token expired (never on wrong credentials).
 * Credentials are included so the backend can rotate the HttpOnly refresh
 * cookie on account switch.
 */
export const authRequest = async <T>(path: string, init: { method?: 'GET' | 'POST', body?: unknown, signal?: AbortSignal } = {}): Promise<T> => {
  if (shouldProactivelyRefresh()) {await refreshSession().catch(() => null)}

  let { response, payload } = await send<T>(path, init)
  if (response.status === 401 && SESSION_401_CODES.has(payload?.code)) {
    const refreshed = await refreshSession().catch(() => null)
    if (refreshed) {({ response, payload } = await send<T>(path, init))}
  }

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
  await authRequest<LinkedAccount[]>('/links')

/** Se emite en `window` cuando cambia la lista de cuentas vinculadas (vincular/desvincular). */
export const LINKED_ACCOUNTS_CHANGED = 'linked-accounts:changed'

const notifyLinkedAccountsChanged = (): void => {
  if (typeof window !== 'undefined') {window.dispatchEvent(new Event(LINKED_ACCOUNTS_CHANGED))}
}

export const linkAccountWithGoogle = async (idToken: string): Promise<LinkedAccount> => {
  const linked = await authRequest<LinkedAccount>('/links/google', { method: 'POST', body: { idToken } })
  notifyLinkedAccountsChanged()
  return linked
}

/** Completes a broker transaction bound to the authenticated linking account. */
export const completeBrokerAccountLink = async (transactionId: string, assertion: string): Promise<LinkedAccount> => {
  const linked = await authRequest<LinkedAccount>('/identity/complete', { method: 'POST', body: { transactionId, assertion } })
  notifyLinkedAccountsChanged()
  return linked
}

export const linkAccountWithPassword = async (email: string, password: string): Promise<LinkedAccount> => {
  const linked = await authRequest<LinkedAccount>('/links/password', { method: 'POST', body: { email, password } })
  notifyLinkedAccountsChanged()
  return linked
}

export const unlinkAccount = async (userId: string): Promise<boolean> => {
  const { removed } = await authRequest<{ removed: boolean }>('/links/unlink', { method: 'POST', body: { userId } })
  notifyLinkedAccountsChanged()
  return removed
}

/** Fresh proof of the target account (step-up). */
export interface SwitchProof {
  idToken?: string
  password?: string
}

/**
 * Returns a regular login payload of the linked account (its own token).
 * Throws code STEP_UP_REQUIRED when the target account must be confirmed:
 * call again with a `proof` (Google ID token or its password).
 */
export const switchToLinkedAccount = async (userId: string, idStore?: string, proof: SwitchProof = {}): Promise<SessionResponseData> =>
  await authRequest<SessionResponseData>('/switch', { method: 'POST', body: { userId, idStore, ...proof } })

/** Completes a broker transaction whose target account and store were bound by the local backend. */
export const completeBrokerAccountSwitch = async (transactionId: string, assertion: string): Promise<SessionResponseData> =>
  await authRequest<SessionResponseData>('/identity/complete', { method: 'POST', body: { transactionId, assertion } })

/** Completes the LICENSE_ENROLL broker transaction: the backend links the store and starts the trial. */
export const completeBrokerLicenseEnrollment = async (transactionId: string, assertion: string): Promise<unknown> =>
  await authRequest<unknown>('/identity/complete', { method: 'POST', body: { transactionId, assertion } })
