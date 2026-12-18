/** Accept only the result of this window, origin and transaction. */
export function waitForBroker(
  popup: Window, authorizationUrl: string, transactionId: string, signal: AbortSignal
) {
  const origin = new URL(authorizationUrl).origin
  return new Promise<{ transactionId: string, assertion: string }>((resolve, reject) => {
    const cleanup = () => {
      window.removeEventListener('message', receive)
      signal.removeEventListener('abort', abort)
      window.clearTimeout(timeout)
    }
    const abort = () => {
      cleanup()
      reject(signal.reason)
    }
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== popup) {return}
      const result = event.data
      if (result?.type !== 'auth-broker-result' || result.transactionId !== transactionId) {return}
      cleanup()
      if (result.status !== 'success' || typeof result.assertion !== 'string' || !result.assertion) {
        reject(new Error('Google no confirmó el acceso. Puedes volver a intentarlo.'))
        return
      }
      resolve({ transactionId, assertion: result.assertion })
    }
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('Authentication timed out'))
    }, 540_000)
    if (signal.aborted) {abort(); return}
    signal.addEventListener('abort', abort)
    window.addEventListener('message', receive)
    try { popup.location.replace(authorizationUrl) } catch (error) {
      cleanup()
      reject(error)
    }
  })
}
