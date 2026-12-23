import { backendBaseUrl } from '../network/backendUrl'

/** Code the backend answers when the store requires paired devices and this one is not. */
export const DEVICE_NOT_PAIRED = 'DEVICE_NOT_PAIRED'

export const PAIR_PATH = '/pair'

/** Where /pair may return to (no open redirects): sign-in pages, invitations, or an in-app page. */
const ALLOWED_RETURN = /^\/(?:login(?:\/(?:password|email|qr))?|invitation\/[A-Za-z0-9_.%-]{1,220})$/
/** Same-origin app path: one leading slash, plain segments, optional simple query; never /pair itself. */
const IN_APP_RETURN = /^\/(?!pair(?:[/?]|$))[A-Za-z0-9_-][A-Za-z0-9/_.-]{0,200}(?:\?[A-Za-z0-9=&_.%-]{0,300})?$/

export const safePairReturn = (value: string | null | undefined): string =>
  value && (ALLOWED_RETURN.test(value) || IN_APP_RETURN.test(value)) ? value : '/login'

/** Link to the pairing page that comes back to `returnTo` once paired. */
export const pairHref = (returnTo?: string | null): string =>
  `${PAIR_PATH}?next=${encodeURIComponent(safePairReturn(returnTo))}`

/** Accepts "s7cg-ysqy" or spaces; returns the 8-character code or null. */
export const normalizePairingCode = (value: string): string | null => {
  const code = value.toUpperCase().replace(/[\s-]/g, '')
  return /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/.test(code) ? code : null
}

/** Code carried in the URL fragment (`#code=…` or `#pair=…`): never sent to any server. */
export const pairingCodeFromHash = (hash: string): string | null => {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  return normalizePairingCode(params.get('code') ?? params.get('pair') ?? '')
}

export class DevicePairingFailure extends Error {
  constructor (message: string, readonly code: string | null) {
    super(message)
    this.name = 'DevicePairingFailure'
  }
}

interface ApiAnswer<T> { success?: boolean, code?: string, error?: string, data?: T }

const endpoint = (path: string): string => {
  const base = backendBaseUrl()
  if (!base) {throw new DevicePairingFailure('El servicio de acceso no está configurado.', null)}
  return `${base}/api/auth/devices${path}`
}

/**
 * Redeems a pairing code for this device. The backend keeps the device secret in an HttpOnly
 * cookie: this page never sees it.
 */
export const pairThisDevice = async (input: { code: string, name?: string }): Promise<{ id: string, name: string, idStore: string }> => {
  let response: Response
  try {
    response = await fetch(endpoint('/pair'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      cache: 'no-store',
      body: JSON.stringify({ code: input.code, ...(input.name ? { name: input.name } : {}) })
    })
  } catch {
    throw new DevicePairingFailure('No pudimos conectar con el equipo principal. Revisa que estés en la misma red Wi-Fi.', null)
  }
  const body = await response.json().catch(() => ({})) as ApiAnswer<{ id: string, name: string, idStore: string }>
  if (response.status === 429) {
    throw new DevicePairingFailure('Demasiados intentos desde este dispositivo. Espera unos minutos e inténtalo de nuevo.', 'RATE_LIMITED')
  }
  if (!response.ok || !body.success || !body.data) {
    throw new DevicePairingFailure(body.error ?? 'No fue posible vincular el dispositivo.', body.code ?? null)
  }
  return body.data
}
