import type { StatusTone } from 'pkg-components'

export const SESSION_STATUS_TONE: Record<string, StatusTone> = {
  ready: 'success',
  qr_pending: 'pending',
  authenticated: 'progress',
  connecting: 'progress',
  disconnected: 'expired',
  unavailable: 'failed'
}

export const SESSION_STATUS_LABEL: Record<string, string> = {
  ready: 'Conectado',
  qr_pending: 'Esperando escaneo',
  authenticated: 'Conectando…',
  connecting: 'Conectando…',
  disconnected: 'Desconectado',
  unavailable: 'Servicio no disponible'
}

/**
 * Phase-aware status of a WhatsApp session (falls back to the legacy
 * `status` with older services). Distinguishes waiting for resources,
 * scanning, syncing, automatic recovery and manual intervention.
 */
export const SESSION_PHASE_VIEW: Record<string, { label: string, tone: StatusTone, hint: string | null }> = {
  stopped: { label: 'Desconectado', tone: 'expired', hint: null },
  queued: { label: 'En espera', tone: 'pending', hint: 'Otro WhatsApp se está iniciando; sigue en cola.' },
  starting: { label: 'Iniciando…', tone: 'progress', hint: 'Abriendo WhatsApp en este equipo.' },
  qr_required: { label: 'Esperando escaneo', tone: 'pending', hint: 'Escanea el código QR desde tu teléfono.' },
  authenticated: { label: 'Sincronizando…', tone: 'progress', hint: 'QR aceptado. Sincronizando con tu teléfono.' },
  ready: { label: 'Conectado', tone: 'success', hint: null },
  reconnecting: { label: 'Reconectando…', tone: 'progress', hint: 'Recuperando la conexión automáticamente, sin escanear.' },
  reauth_required: { label: 'Requiere vincular', tone: 'failed', hint: 'WhatsApp cerró la vinculación. Escanea un nuevo código QR.' },
  error: { label: 'Requiere atención', tone: 'failed', hint: 'No se pudo conectar. Reintenta la conexión.' }
}

/** Real cause of a recovery or a failure, when the service reports it. */
export const SESSION_FAILURE_HINT: Record<string, string> = {
  PROFILE_LOCKED: 'Otra instancia del servicio de WhatsApp tiene abierta esta sesión en este equipo; se reintentará sola cuando la libere.',
  CONFLICT: 'WhatsApp Web está abierto en otro lugar con este número. Ciérralo allí y reintenta.',
  LAUNCH_TIMEOUT: 'WhatsApp Web no terminó de cargar. Revisa la conexión a internet; se reintentará.',
  SYNC_TIMEOUT: 'La sincronización con el teléfono tardó demasiado. Mantén el teléfono con internet.',
  BROWSER_CLOSED: 'El navegador de WhatsApp se cerró; se está abriendo de nuevo.',
  BROWSER_UNAVAILABLE: 'No se pudo preparar el navegador que usa WhatsApp. Revisa la conexión a internet o instala Google Chrome, y reintenta.',
  BLOCKED: 'WhatsApp no permitió iniciar esta sesión. Revisa el teléfono.'
}

/** Reported while starting: explains a first start that takes minutes. */
const DOWNLOADING_HINT = 'Descargando el navegador que usa WhatsApp. Solo ocurre la primera vez y puede tardar unos minutos.'

const OFFLINE_VIEW = { label: 'Sin conexión', tone: 'pending' as StatusTone, hint: 'WhatsApp está abierto pero sin internet; se recupera solo cuando vuelva la conexión.' }

export const sessionStatusView = (
  session: { phase?: string | null, status: string, failureKind?: string | null, health?: string | null } | null
): { label: string, tone: StatusTone, hint: string | null } => {
  const status = session?.status ?? 'disconnected'
  if (status === 'unavailable') {return { label: SESSION_STATUS_LABEL.unavailable, tone: 'failed', hint: null }}
  const view = session?.phase ? SESSION_PHASE_VIEW[session.phase] : undefined
  if (session?.phase === 'ready' && session.health === 'degraded') {return OFFLINE_VIEW}
  if (view && session?.phase === 'starting' && session.failureKind === 'BROWSER_DOWNLOADING') {return { ...view, hint: DOWNLOADING_HINT }}
  const cause = session?.failureKind ? SESSION_FAILURE_HINT[session.failureKind] : undefined
  if (view && cause && (session?.phase === 'reconnecting' || session?.phase === 'error')) {return { ...view, hint: cause }}
  if (view) {return view}
  return { label: SESSION_STATUS_LABEL[status] ?? status, tone: SESSION_STATUS_TONE[status] ?? 'expired', hint: null }
}

export type WhatsappSessionAction = 'retry' | 'link' | null

/**
 * Explicit action a person can take on a session, from its phase: retry while
 * it recovers or failed, link again when WhatsApp revoked it or it is stopped.
 * In-progress phases (queued, starting, scanning, syncing) and a ready session
 * offer none. Older services without phase fall back to the legacy status.
 */
export const whatsappSessionAction = (session: { phase?: string | null, status?: string | null } | null): WhatsappSessionAction => {
  const phase = session?.phase
  if (phase === 'reconnecting' || phase === 'error') {return 'retry'}
  if (phase === 'reauth_required' || phase === 'stopped') {return 'link'}
  if (phase) {return null}
  return session?.status === 'disconnected' ? 'link' : null
}

/** True when the backend rejected the operation for lack of permission (GraphQL FORBIDDEN). */
export const isForbiddenError = (error: unknown): boolean =>
  (error as { graphQLErrors?: Array<{ extensions?: { code?: unknown } }> } | null)?.graphQLErrors?.[0]?.extensions?.code === 'FORBIDDEN'
