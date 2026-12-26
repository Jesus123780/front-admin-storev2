import { clearSetupRedirectFlags } from '../../container/setup/steps'

/** Only a short-lived event is kept across navigation. Never store credentials here. */
export type SessionEvent = 'login' | 'logout'
const key = 'app.session.notice'
const ttl = 60_000

export function queueSessionNotice(event: SessionEvent) {
  try {
    if (event === 'login') {
      sessionStorage.removeItem('app.session.expired')
      sessionStorage.removeItem('app.session.logout-handled')
      sessionStorage.removeItem('app.access.revoked')
      // However the previous session ended (logout, expired, revoked), this sign-in is told its trial days again.
      clearSetupRedirectFlags(sessionStorage)
    }
    sessionStorage.setItem(key, JSON.stringify({ event, at: Date.now() }))
  } catch { /* Browser storage can be disabled. */ }
}

export function clearSessionNotice() {
  try { sessionStorage.removeItem(key) } catch { /* Storage unavailable. */ }
}

export function takeSessionNotice(): SessionEvent | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) {return null}
    clearSessionNotice()
    const { at, event } = JSON.parse(raw)
    if (!Number.isFinite(at) || at > Date.now() || Date.now() - at > ttl) {return null}
    return event === 'login' || event === 'logout' ? event : null
  } catch { return null }
}

export function sessionToast(event: SessionEvent, otherTab = false) {
  if (event === 'login') {
    return {
      title: otherTab ? 'Sesión iniciada en otra pestaña' : 'Sesión iniciada',
      description: otherTab ? 'Recarga esta pestaña para ver la sesión actual.' : 'Ya puedes continuar en la aplicación.',
      backgroundColor: 'success'
    }
  }
  return {
    title: otherTab ? 'Sesión cerrada en otra pestaña' : 'Sesión cerrada',
    description: 'Para volver a entrar, inicia sesión de nuevo.',
    backgroundColor: 'info'
  }
}
