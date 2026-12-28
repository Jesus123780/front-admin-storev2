import { authRequest } from './accountLinks'
import { type AccountConfirmation, requestAccountConfirmIdentity } from './identityBroker'

export interface AccountSecurity {
  email: string
  hasPassword: boolean
}

const CANCELLED = 'Cancelaste la confirmación.'

/** Con qué confirma: la prueba de Google (un solo uso) o la contraseña actual. */
export type Confirmation = { proof: string } | { password: string }

export const fetchAccountSecurity = async (): Promise<AccountSecurity> => await authRequest<AccountSecurity>('/account/security')

/**
 * Abre Google y devuelve una prueba que solo sirve para esta acción. Debe llamarse dentro del clic: abre una ventana.
 * `signal` cancela la espera; en escritorio Google abre en el navegador y la aplicación no se entera si lo cierran.
 */
export const confirmWithGoogle = async (confirmation: AccountConfirmation, idStore?: string, signal?: AbortSignal): Promise<string> => {
  const { transactionId, assertion } = await requestAccountConfirmIdentity(confirmation, idStore, signal)
  const { proof } = await authRequest<{ proof: string }>('/identity/complete', { method: 'POST', body: { transactionId, assertion }, signal })
    .catch((error: unknown) => { throw signal?.aborted ? new Error(CANCELLED) : error })
  if (signal?.aborted) {throw new Error(CANCELLED)}
  return proof
}

/** Token de un solo uso para la pantalla de nueva contraseña. */
export const requestPasswordToken = async (confirmation: Confirmation): Promise<string> => {
  const { resetToken } = await authRequest<{ resetToken: string }>('/account/password-token', { method: 'POST', body: confirmation })
  return resetToken
}
