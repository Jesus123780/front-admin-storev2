import { ApolloError } from '@apollo/client'

/** Qué falló al pedir, autorizar, aplicar o descartar. `field`: el aviso va junto a la contraseña, no en un bloque aparte. */
export interface CorrectionFailure { title: string, message: string, field: boolean }

const TITLES: Record<string, string> = {
  CORRECTION_OWNER_LOCKED: 'Demasiados intentos',
  CORRECTION_OWNER_UNAVAILABLE: 'No se pudo comprobar la contraseña',
  PASSWORD_REQUIRED: 'Autoriza con tu contraseña',
  CORRECTION_PROOF_INVALID: 'Confirma otra vez con Google',
  CORRECTION_CHANGED: 'Algo cambió desde la revisión',
  CORRECTION_REQUEST_EXPIRED: 'La solicitud venció',
  CORRECTION_APPROVAL_EXPIRED: 'La autorización venció',
  CORRECTION_STATE: 'Ya se resolvió',
  CORRECTION_FORBIDDEN: 'No puedes hacer esta acción',
  FORBIDDEN: 'No puedes hacer esta acción',
  INVALID_TENANT: 'No puedes hacer esta acción'
}
const SESSION_CODES: ReadonlySet<string> = new Set(['UNAUTHENTICATED', 'SESSION_EXPIRED'])
const SESSION: CorrectionFailure = { title: 'Tu sesión venció', message: 'Entra de nuevo y vuelve a esta venta. Si la solicitud ya existía, sigue ahí.', field: false }
const OFFLINE: CorrectionFailure = { title: 'Sin conexión con el servidor', message: 'No sabemos si alcanzó a registrarse. Cuando vuelva la conexión, revisa el estado de la solicitud antes de repetir.', field: false }
const NOT_SENT: CorrectionFailure = { title: 'Sin conexión con el servidor', message: 'No se registró nada. Cuando vuelva la conexión, inténtalo de nuevo.', field: false }
const UNCERTAIN: CorrectionFailure = { title: 'El servidor no confirmó el resultado', message: 'No sabemos si alcanzó a registrarse. Revisa el estado de la solicitud antes de repetir.', field: false }
/** Rechazos HTTP sin código propio. El mensaje es para cuando el servidor tampoco lo explica. */
const BARE: Record<number, CorrectionFailure> = {
  403: { title: 'No puedes hacer esta acción', message: 'El servidor no la permitió con tu usuario.', field: false },
  429: { title: 'Demasiados intentos', message: 'Espera un momento y vuelve a intentarlo.', field: false }
}

interface ServerError { message?: string, extensions?: { code?: unknown } }
/** Con HTTP de error, el motivo del servidor viene dentro de `networkError`, no en `graphQLErrors`. */
const serverErrorOf = (error: ApolloError): ServerError | undefined => {
  if (error.graphQLErrors.length > 0) {return error.graphQLErrors[0]}
  const errors = (error.networkError as { result?: { errors?: unknown } } | null)?.result?.errors
  return Array.isArray(errors) ? errors[0] as ServerError | undefined : undefined
}
const statusOf = (error: unknown): number | undefined => {
  const status = error instanceof ApolloError ? (error.networkError as { statusCode?: unknown } | null)?.statusCode : (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : undefined
}
/** Petición sin respuesta: `fetch` lanza TypeError. Un `Error` simple es del enlace de sesión y trae su propio mensaje. */
const unanswered = (error: ApolloError): boolean => error.networkError !== null && statusOf(error) === undefined && error.networkError.name !== 'Error'

/** Texto para mostrar: el del servidor, y nunca el mensaje técnico en inglés de una respuesta HTTP o de `fetch`. */
export const errorText = (error: unknown): string => {
  const generic = 'No se pudo conectar con el servidor. Inténtalo de nuevo.'
  if (error instanceof ApolloError) {
    const message = serverErrorOf(error)?.message
    if (message) {return message}
    if (statusOf(error) !== undefined || unanswered(error)) {return generic}
  }
  return error instanceof Error && error.message ? error.message : generic
}

/**
 * Solo clasifica y titula: el texto del servidor se conserva tal cual.
 * @param error - Lo que lanzó la acción.
 * @param action - Título si el código no tiene uno propio.
 * @param viaGoogle - La acción empezó por Google: lo que no viene de Apollo falló antes de enviar la autorización.
 */
export const correctionFailure = (error: unknown, action: string, viaGoogle = false): CorrectionFailure => {
  const server = error instanceof ApolloError ? serverErrorOf(error) : undefined
  const raw = error instanceof ApolloError ? server?.extensions?.code : (error as { code?: unknown } | null)?.code
  const code = typeof raw === 'string' ? raw : ''
  const status = statusOf(error)
  // Otra cuenta de Google también responde 401, con su propio código: ese mensaje dice cuál usar.
  if (SESSION_CODES.has(code) || (status === 401 && (code === '' || code === 'NOT_LINKED'))) {return SESSION}
  if (error instanceof TypeError) {return viaGoogle ? NOT_SENT : OFFLINE}
  // Error sin clasificar del servidor: pudo ocurrir después de guardar.
  if (error instanceof ApolloError && code === 'INTERNAL_SERVER_ERROR') {return UNCERTAIN}
  if (error instanceof ApolloError && code === '') {
    if (unanswered(error)) {return OFFLINE}
    // Fallo del servidor o respuesta ilegible: pudo haberse registrado.
    if (status !== undefined && (status < 400 || status >= 500)) {return UNCERTAIN}
    if (status !== undefined && !server?.message) {return BARE[status] ?? { title: action, message: 'El servidor no aceptó la solicitud. Inténtalo de nuevo.', field: false }}
  }
  return { title: TITLES[code] ?? (code === '' && status !== undefined ? BARE[status]?.title : undefined) ?? action, message: errorText(error), field: code === 'CORRECTION_OWNER_DENIED' }
}
