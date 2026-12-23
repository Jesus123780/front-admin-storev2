import { fetchJson } from 'npm-pkg-hook'

import { backendBaseUrl } from '../network/backendUrl'
import { DEVICE_NOT_PAIRED } from './devicePairing'
import { buildSessionCookies, type SessionResponseData } from './buildSessionCookies'

interface PasswordLoginResponse {
  success?: boolean
  /** DEVICE_NOT_PAIRED (403): the store requires paired devices. */
  code?: string
  error?: string
  data?: SessionResponseData
  /** Failed attempts left before the account is locked (401). */
  attemptsLeft?: number
  /** Bucket that locked the request (429): "login:email" | "login:ip". */
  limit?: string
  retryAfterSeconds?: number
}

const minutes = (seconds: number): string => {
  const value = Math.max(1, Math.ceil(seconds / 60))
  return `${value} ${value === 1 ? 'minuto' : 'minutos'}`
}

/** Login failure with what the person needs to know (attempts left, lock time). */
export class PasswordLoginError extends Error {
  constructor (
    message: string,
    readonly kind: 'INVALID' | 'LOCKED_ACCOUNT' | 'LOCKED_DEVICE' | 'DEVICE_NOT_PAIRED' | 'OTHER',
    readonly attemptsLeft: number | null = null,
    readonly retryAfterSeconds: number | null = null
  ) {
    super(message)
    this.name = 'PasswordLoginError'
  }
}

/** Builds the message from the server's answer (exported for tests). */
export const loginErrorFrom = (status: number | undefined, payload: PasswordLoginResponse | undefined): PasswordLoginError => {
  if (status === 429) {
    const wait = minutes(Number(payload?.retryAfterSeconds ?? 900))
    return payload?.limit === 'login:ip'
      ? new PasswordLoginError(`Demasiados intentos desde este equipo. Podrás intentarlo de nuevo en ${wait}.`, 'LOCKED_DEVICE', 0, payload?.retryAfterSeconds ?? null)
      : new PasswordLoginError(
        `Tu acceso con contraseña está bloqueado por reintentos. Podrás intentarlo de nuevo en ${wait}. Mientras tanto puedes ingresar con Google o recuperar tu contraseña (eso también te desbloquea).`,
        'LOCKED_ACCOUNT', 0, payload?.retryAfterSeconds ?? null
      )
  }
  if (status === 403 && payload?.code === DEVICE_NOT_PAIRED) {
    return new PasswordLoginError(
      payload.error ?? 'Este dispositivo no está vinculado al comercio. Pide a un administrador el código de vinculación.',
      'DEVICE_NOT_PAIRED'
    )
  }
  if (status === 401) {
    const left = typeof payload?.attemptsLeft === 'number' ? payload.attemptsLeft : null
    if (left === null) {return new PasswordLoginError('Correo o contraseña incorrectos.', 'INVALID')}
    const tail = left === 0
      ? 'Era tu último intento: el próximo error bloqueará el ingreso con contraseña por 15 minutos.'
      : `Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`} antes del bloqueo.`
    return new PasswordLoginError(`Correo o contraseña incorrectos. ${tail}`, 'INVALID', left)
  }
  return new PasswordLoginError(payload?.error ?? 'No pudimos iniciar sesión. Inténtalo de nuevo.', 'OTHER')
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
  const BACKEND_URL = backendBaseUrl()
  if (!BACKEND_URL) {throw new Error('El servicio de acceso no está configurado.')}

  const response = await fetchJson(`${BACKEND_URL}/api/auth/password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email: email.trim().toLowerCase(), password, idStore: idStore ?? undefined })
  }).catch((error: unknown) => {
    const { data, response } = (error ?? {}) as { data?: PasswordLoginResponse, response?: { status?: number } }
    if (!response && !data) {
      throw new PasswordLoginError('No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.', 'OTHER')
    }
    throw loginErrorFrom(response?.status, data)
  }) as PasswordLoginResponse

  if (!response?.success || !response.data) {
    throw new Error(response?.error ?? 'Correo o contraseña incorrectos.')
  }

  return buildSessionCookies(response.data)
}
