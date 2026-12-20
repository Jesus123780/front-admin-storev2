import { getDeviceId } from '../../../apollo/getDeviceId'
import { getAccessToken } from '../../../apollo/helpers/session-token'
import { backendBaseUrl } from '../network/backendUrl'

interface BrokerStartResponse {
  success?: boolean
  error?: string
  data?: { transactionId?: string, authorizationUrl?: string }
}

interface BrokerResult {
  transactionId: string
  assertion: string
}

interface ElectronIpc {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
  on: (channel: string, listener: (event: unknown, payload?: unknown) => void) => void
  removeListener: (channel: string, listener: (event: unknown, payload?: unknown) => void) => void
}

const electronIpc = (): ElectronIpc | undefined => {
  if (typeof window === 'undefined') {return undefined}
  return (window as unknown as { electron?: { ipcRenderer?: ElectronIpc } }).electron?.ipcRenderer
}

/**
 * Runs central OIDC for a sensitive action while keeping Google credentials
 * out of the POS renderer. The local backend binds the transaction to the
 * authenticated account and the requested linked-account/store destination.
 * Popup creation is synchronous so browser popup blockers allow the flow.
 */
const requestIdentityBroker = (
  purpose: 'ACCOUNT_SWITCH' | 'ACCOUNT_LINK' | 'LICENSE_ENROLL',
  targetUserId?: string,
  idStore?: string
): Promise<BrokerResult> => {
  const ipc = electronIpc()
  const isElectron = Boolean(ipc)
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

    let desktopCallback: { callbackUrl?: string, callbackSecret?: string } = {}
    if (isElectron) {
      if (!ipc || typeof ipc.invoke !== 'function' || typeof ipc.on !== 'function' || typeof ipc.removeListener !== 'function') {
        throw new Error('No se pudo preparar el retorno seguro al escritorio.')
      }
      desktopCallback = await ipc.invoke('auth-broker:prepare') as typeof desktopCallback
    }

    const startResponse = await fetch(`${backend}/api/auth/identity/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        purpose,
        ...(targetUserId ? { targetUserId } : {}),
        ...(idStore ? { idStore } : {}),
        deviceId,
        ...desktopCallback
      }),
      credentials: 'include',
      cache: 'no-store'
    })
    const start = await startResponse.json().catch(() => ({})) as BrokerStartResponse
    const transactionId = start.data?.transactionId
    const authorizationUrl = start.data?.authorizationUrl
    if (!startResponse.ok || !transactionId || !authorizationUrl) {
      authWindow?.close()
      throw new Error(start.error || 'No fue posible iniciar la confirmación segura.')
    }

    let result: BrokerResult | null
    if (isElectron) {
      result = await new Promise<BrokerResult | null>((resolve, reject) => {
        if (!ipc) { resolve(null); return }
        const timeout = setTimeout(() => { cleanup(); resolve(null) }, 540_000)
        const cleanup = () => { clearTimeout(timeout); ipc.removeListener('auth-broker:result', listener) }
        const listener = (_event: unknown, payload?: unknown) => {
          const value = payload as { transactionId?: unknown, assertion?: unknown, status?: unknown } | undefined
          if (value?.transactionId !== transactionId) {return}
          cleanup()
          resolve(value.status === 'success' && typeof value.assertion === 'string'
            ? { transactionId, assertion: value.assertion }
            : null)
        }
        ipc.on('auth-broker:result', listener)
        void ipc.invoke('auth-broker:open', authorizationUrl).catch(error => { cleanup(); reject(error) })
      })
    } else {
      result = await new Promise<BrokerResult | null>(resolve => {
        if (!authWindow) { resolve(null); return }
        const brokerOrigin = new URL(authorizationUrl).origin
        const timeout = setTimeout(() => { cleanup(); resolve(null) }, 540_000)
        const closedPoll = setInterval(() => {
          if (authWindow.closed) {
            cleanup()
            resolve(null)
          }
        }, 500)
        const cleanup = () => {
          clearTimeout(timeout)
          clearInterval(closedPoll)
          window.removeEventListener('message', listener)
          authWindow.close()
        }
        const listener = (event: MessageEvent<unknown>) => {
          if (event.origin !== brokerOrigin || event.source !== authWindow) {return}
          const value = event.data as { type?: unknown, transactionId?: unknown, assertion?: unknown, status?: unknown }
          if (value?.type !== 'auth-broker-result' || value.transactionId !== transactionId) {return}
          cleanup()
          resolve(value.status === 'success' && typeof value.assertion === 'string'
            ? { transactionId, assertion: value.assertion }
            : null)
        }
        window.addEventListener('message', listener)
        authWindow.location.replace(authorizationUrl)
      })
    }
    if (!result) {throw new Error('La confirmación fue cancelada o venció. Inténtalo nuevamente.')}
    return result
  })().catch(error => {
    authWindow?.close()
    throw error
  })
}

export const requestAccountSwitchIdentity = (targetUserId: string, idStore?: string): Promise<BrokerResult> =>
  requestIdentityBroker('ACCOUNT_SWITCH', targetUserId, idStore)

export const requestAccountLinkIdentity = (): Promise<BrokerResult> =>
  requestIdentityBroker('ACCOUNT_LINK')

/** Owner confirms with Google to activate the subscription (free trial) of the active store. */
export const requestLicenseEnrollIdentity = (idStore: string): Promise<BrokerResult> =>
  requestIdentityBroker('LICENSE_ENROLL', undefined, idStore)
