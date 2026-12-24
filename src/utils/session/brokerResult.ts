/** How the result of the central authorization service comes back to this page (window or desktop shell). */

export interface ElectronIpc {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
  on: (channel: string, listener: (event: unknown, payload?: unknown) => void) => void
  removeListener: (channel: string, listener: (event: unknown, payload?: unknown) => void) => void
}

export interface DesktopReturn {
  callbackUrl: string
  callbackSecret: string
}

export type BrokerOutcome =
  | { status: 'success', assertion: string }
  | { status: 'cancelled' | 'failed' }

const RESULT_TIMEOUT_MS = 540_000

export const electronIpc = (): ElectronIpc | undefined => {
  if (typeof window === 'undefined') {return undefined}
  return (window as unknown as { electron?: { ipcRenderer?: ElectronIpc } }).electron?.ipcRenderer
}

/** Opens the one-use loopback listener of the desktop shell. */
export const prepareDesktopReturn = async (): Promise<DesktopReturn> => {
  const ipc = electronIpc()
  if (!ipc || typeof ipc.invoke !== 'function' || typeof ipc.on !== 'function' || typeof ipc.removeListener !== 'function') {
    throw new Error('No se pudo preparar el retorno seguro al escritorio.')
  }
  return await ipc.invoke('auth-broker:prepare') as DesktopReturn
}

/** Null when the message is not the result of this transaction. */
export const readBrokerOutcome = (raw: unknown, transactionId: string): BrokerOutcome | null => {
  const value = raw as { transactionId?: unknown, assertion?: unknown, status?: unknown } | null | undefined
  if (value?.transactionId !== transactionId) {return null}
  if (value.status === 'success' && typeof value.assertion === 'string' && value.assertion) {
    return { status: 'success', assertion: value.assertion }
  }
  return { status: value.status === 'cancelled' ? 'cancelled' : 'failed' }
}

export const awaitDesktopResult = async (
  authorizationUrl: string, transactionId: string, signal?: AbortSignal
): Promise<BrokerOutcome> => await new Promise((resolve, reject) => {
  const ipc = electronIpc()
  if (!ipc) { resolve({ status: 'failed' }); return }
  const finish = (outcome: BrokerOutcome): void => { cleanup(); resolve(outcome) }
  const abort = (): void => { finish({ status: 'cancelled' }) }
  const listener = (_event: unknown, payload?: unknown): void => {
    const outcome = readBrokerOutcome(payload, transactionId)
    if (outcome) {finish(outcome)}
  }
  const timeout = setTimeout(() => { finish({ status: 'failed' }) }, RESULT_TIMEOUT_MS)
  const cleanup = (): void => {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
    ipc.removeListener('auth-broker:result', listener)
  }
  signal?.addEventListener('abort', abort)
  ipc.on('auth-broker:result', listener)
  void ipc.invoke('auth-broker:open', authorizationUrl).catch(error => { cleanup(); reject(error) })
})

export interface WindowResultOptions {
  signal?: AbortSignal
  /**
   * Channel used by the return page when the browser dropped `window.opener` (installed apps on
   * Android). A window that looks closed is then not taken as cancelled: it may just be detached.
   */
  fallbackChannel?: string
}

export const awaitWindowResult = async (
  authWindow: Window, authorizationUrl: string, transactionId: string, { signal, fallbackChannel }: WindowResultOptions = {}
): Promise<BrokerOutcome> => await new Promise(resolve => {
  const brokerOrigin = new URL(authorizationUrl).origin
  const channel = fallbackChannel && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(fallbackChannel) : null
  const finish = (outcome: BrokerOutcome): void => { cleanup(); resolve(outcome) }
  const abort = (): void => { finish({ status: 'cancelled' }) }
  const listener = (event: MessageEvent<unknown>): void => {
    if (event.origin !== brokerOrigin || event.source !== authWindow) {return}
    if ((event.data as { type?: unknown } | null)?.type !== 'auth-broker-result') {return}
    const outcome = readBrokerOutcome(event.data, transactionId)
    if (outcome) {finish(outcome)}
  }
  const timeout = setTimeout(() => { finish({ status: 'failed' }) }, RESULT_TIMEOUT_MS)
  const closedPoll = setInterval(() => { if (!channel && authWindow.closed) {finish({ status: 'cancelled' })} }, 500)
  const cleanup = (): void => {
    clearTimeout(timeout)
    clearInterval(closedPoll)
    signal?.removeEventListener('abort', abort)
    window.removeEventListener('message', listener)
    channel?.close()
    authWindow.close()
  }
  signal?.addEventListener('abort', abort)
  window.addEventListener('message', listener)
  // Same origin only: the browser does not deliver these messages to other sites.
  if (channel) {
    channel.onmessage = event => {
      const outcome = readBrokerOutcome(event.data, transactionId)
      if (!outcome) {return}
      channel.postMessage({ type: 'received', transactionId })
      finish(outcome)
    }
  }
  authWindow.location.replace(authorizationUrl)
})
