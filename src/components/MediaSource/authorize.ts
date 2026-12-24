import type { ApolloClient } from '@apollo/client'

import {
  awaitDesktopResult, awaitWindowResult, electronIpc, prepareDesktopReturn
} from '../../utils/session/brokerResult'
import {
  COMPLETE_MEDIA_SOURCE_CONNECTION, type MediaActionResponse, type MediaAuthorization, type MediaProvider,
  START_MEDIA_SOURCE_CONNECTION
} from './queries'

export const MEDIA_AUTHORIZATION_CHANNEL = 'pos-media-authorization'

export type AuthorizationResult = { status: 'connected' | 'cancelled' } | { status: 'failed', message: string }

const GENERIC_ERROR = 'No se pudo conectar la cuenta. Revisa la conexión e inténtalo de nuevo.'

/**
 * Connects the account in another window (or the system browser on desktop), so the form that
 * opened the gallery stays as it is. MUST be called straight from the click: the window is opened
 * synchronously because browsers block it otherwise.
 */
export const authorizeMediaSource = (
  client: ApolloClient<object>, provider: MediaProvider, signal: AbortSignal
): Promise<AuthorizationResult> => {
  const desktop = Boolean(electronIpc())
  const authWindow = desktop ? null : window.open('about:blank', '_blank')
  if (!desktop && !authWindow) {
    return Promise.resolve({ status: 'failed', message: 'El navegador bloqueó la ventana. Permite las ventanas emergentes de esta página e inténtalo de nuevo.' })
  }

  return (async (): Promise<AuthorizationResult> => {
    const { data } = await client.mutate<{ startMediaSourceConnection: MediaAuthorization }>({
      mutation: START_MEDIA_SOURCE_CONNECTION,
      variables: { provider, desktop: desktop ? await prepareDesktopReturn() : null }
    })
    const start = data?.startMediaSourceConnection
    if (!start?.success || !start.transactionId || !start.authorizationUrl) {
      return { status: 'failed', message: start?.message || GENERIC_ERROR }
    }
    if (signal.aborted) {return { status: 'cancelled' }}

    const outcome = authWindow
      ? await awaitWindowResult(authWindow, start.authorizationUrl, start.transactionId, { signal, fallbackChannel: MEDIA_AUTHORIZATION_CHANNEL })
      : await awaitDesktopResult(start.authorizationUrl, start.transactionId, signal)
    if (outcome.status === 'cancelled') {return { status: 'cancelled' }}
    if (outcome.status !== 'success') {return { status: 'failed', message: 'La autorización no se completó. Inténtalo de nuevo.' }}

    const { data: completed } = await client.mutate<{ completeMediaSourceConnection: MediaActionResponse }>({
      mutation: COMPLETE_MEDIA_SOURCE_CONNECTION,
      variables: { provider, transactionId: start.transactionId, assertion: outcome.assertion }
    })
    const result = completed?.completeMediaSourceConnection
    return result?.success ? { status: 'connected' } : { status: 'failed', message: result?.message || GENERIC_ERROR }
  })()
    .catch((): AuthorizationResult => ({ status: 'failed', message: GENERIC_ERROR }))
    .finally(() => { authWindow?.close() })
}
