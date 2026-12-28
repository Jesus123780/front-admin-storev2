import { getDeviceId } from '../../../apollo/getDeviceId'
import { getAccessToken } from '../../../apollo/helpers/session-token'
import { backendBaseUrl } from '../network/backendUrl'
import { AccountLinkRequestError } from './accountLinks'
import {
 awaitDesktopResult, awaitWindowResult, type DesktopReturn, electronIpc, prepareDesktopReturn 
} from './brokerResult'

interface BrokerStartResponse {
  success?: boolean
  error?: string
  code?: string
  data?: { transactionId?: string, authorizationUrl?: string }
}

interface BrokerResult {
  transactionId: string
  assertion: string
}

/** Qué confirma la persona: el backend liga la prueba a esta acción y a este recurso. */
export interface AccountConfirmation {
  action: 'APPROVE_CORRECTION' | 'PASSWORD'
  resource?: string
}

const CANCELLED = 'La confirmación fue cancelada o venció. Inténtalo nuevamente.'

/** Sin el servicio de identidad activo no se ofrece confirmar con Google. */
export const googleConfirmationEnabled = (): boolean => process.env.NEXT_PUBLIC_AUTH_BROKER_ENABLED === 'true'

/**
 * Runs central OIDC for a sensitive action while keeping Google credentials
 * out of the POS renderer. The local backend binds the transaction to the
 * authenticated account and the requested linked-account/store destination.
 * Popup creation is synchronous so browser popup blockers allow the flow.
 */
const requestIdentityBroker = (
  purpose: 'ACCOUNT_SWITCH' | 'ACCOUNT_LINK' | 'LICENSE_ENROLL' | 'ACCOUNT_CONFIRM',
  targetUserId?: string,
  idStore?: string,
  confirmation?: AccountConfirmation,
  signal?: AbortSignal
): Promise<BrokerResult> => {
  const isElectron = Boolean(electronIpc())
  const authWindow = isElectron ? null : window.open('about:blank', '_blank')
  if (!isElectron && !authWindow) {
    return Promise.reject(new Error('Permite las ventanas emergentes para confirmar tu cuenta.'))
  }

  return (async () => {
    if (process.env.NEXT_PUBLIC_AUTH_BROKER_ENABLED !== 'true') {
      throw new Error('La confirmación segura con Google está temporalmente deshabilitada.')
    }
    const backend = backendBaseUrl()
    const token = getAccessToken()
    const deviceId = await getDeviceId()
    if (!backend || !token || !deviceId) {throw new Error('La sesión venció. Inicia sesión nuevamente.')}

    const desktopCallback: Partial<DesktopReturn> = isElectron ? await prepareDesktopReturn() : {}

    const startResponse = await fetch(`${backend}/api/auth/identity/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        purpose,
        ...(targetUserId ? { targetUserId } : {}),
        ...(idStore ? { idStore } : {}),
        ...confirmation,
        deviceId,
        ...desktopCallback
      }),
      credentials: 'include',
      cache: 'no-store',
      signal
    })
    const start = await startResponse.json().catch(() => ({})) as BrokerStartResponse
    const transactionId = start.data?.transactionId
    const authorizationUrl = start.data?.authorizationUrl
    if (!startResponse.ok || !transactionId || !authorizationUrl) {
      authWindow?.close()
      throw new AccountLinkRequestError(start.error || 'No fue posible iniciar la confirmación segura.', start.code, startResponse.status)
    }

    // Cancelar mientras se preparaba: ya no se abre Google.
    if (signal?.aborted) {throw new Error(CANCELLED)}
    const outcome = authWindow
      ? await awaitWindowResult(authWindow, authorizationUrl, transactionId, { signal })
      : await awaitDesktopResult(authorizationUrl, transactionId, signal)
    const result: BrokerResult | null = outcome.status === 'success' ? { transactionId, assertion: outcome.assertion } : null
    if (!result) {throw new Error(CANCELLED)}
    return result
  })().catch(error => {
    authWindow?.close()
    // Al cancelar, `fetch` lanza un error técnico del navegador.
    throw signal?.aborted ? new Error(CANCELLED) : error
  })
}

export const requestAccountSwitchIdentity = (targetUserId: string, idStore?: string): Promise<BrokerResult> =>
  requestIdentityBroker('ACCOUNT_SWITCH', targetUserId, idStore)

export const requestAccountLinkIdentity = (): Promise<BrokerResult> =>
  requestIdentityBroker('ACCOUNT_LINK')

/** Owner confirms with Google to activate the subscription (free trial) of the active store. */
export const requestLicenseEnrollIdentity = (idStore: string): Promise<BrokerResult> =>
  requestIdentityBroker('LICENSE_ENROLL', undefined, idStore)

/** La persona confirma con Google que es la dueña de la sesión, para una acción concreta. */
export const requestAccountConfirmIdentity = (confirmation: AccountConfirmation, idStore?: string, signal?: AbortSignal): Promise<BrokerResult> =>
  requestIdentityBroker('ACCOUNT_CONFIRM', undefined, idStore, confirmation, signal)
