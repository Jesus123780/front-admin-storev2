import { sessionStatusView, whatsappSessionAction } from './sessionStatus'

describe('whatsappSessionAction', () => {
  it('reconexión o error: reintentar ahora', () => {
    expect(whatsappSessionAction({ phase: 'reconnecting', status: 'connecting' })).toBe('retry')
    expect(whatsappSessionAction({ phase: 'error', status: 'disconnected' })).toBe('retry')
  })

  it('vinculación revocada o sesión detenida: vincular de nuevo', () => {
    expect(whatsappSessionAction({ phase: 'reauth_required', status: 'disconnected' })).toBe('link')
    expect(whatsappSessionAction({ phase: 'stopped', status: 'disconnected' })).toBe('link')
  })

  it('fases en curso y sesión lista: sin acción (no se relanza un arranque en curso)', () => {
    for (const phase of ['queued', 'starting', 'qr_required', 'authenticated', 'ready']) {
      expect(whatsappSessionAction({ phase, status: 'connecting' })).toBeNull()
    }
  })

  it('servicio sin fase: solo desconectado ofrece vincular', () => {
    expect(whatsappSessionAction({ status: 'disconnected' })).toBe('link')
    expect(whatsappSessionAction({ status: 'qr_pending' })).toBeNull()
    expect(whatsappSessionAction(null)).toBeNull()
  })
})

describe('sessionStatusView', () => {
  it('la fase manda sobre el estado heredado', () => {
    expect(sessionStatusView({ phase: 'reauth_required', status: 'disconnected' }).label).toBe('Requiere vincular')
    expect(sessionStatusView({ phase: 'reconnecting', status: 'connecting' }).label).toBe('Reconectando…')
  })
})

describe('sessionStatusView · causa real', () => {
  it('reconectando por perfil ocupado explica la causa sin hablar de "otro proceso"', () => {
    const view = sessionStatusView({ phase: 'reconnecting', status: 'connecting', failureKind: 'PROFILE_LOCKED' })
    expect(view.label).toBe('Reconectando…')
    expect(view.hint).toContain('Otra instancia del servicio')
  })

  it('conectado pero sin internet se muestra como "Sin conexión", no como conectado', () => {
    expect(sessionStatusView({ phase: 'ready', status: 'ready', health: 'degraded' })).toMatchObject({ label: 'Sin conexión', tone: 'pending' })
    expect(sessionStatusView({ phase: 'ready', status: 'ready', health: 'ok' }).label).toBe('Conectado')
  })

  it('una causa desconocida conserva el texto de la fase', () => {
    expect(sessionStatusView({ phase: 'error', status: 'disconnected', failureKind: 'TRANSIENT' }).hint).toBe('No se pudo conectar. Reintenta la conexión.')
  })

  it('la descarga del navegador se explica mientras inicia y no queda pegada en otras fases', () => {
    expect(sessionStatusView({ phase: 'starting', status: 'connecting', failureKind: 'BROWSER_DOWNLOADING' }).hint).toContain('Descargando')
    expect(sessionStatusView({ phase: 'qr_required', status: 'qr_pending', failureKind: 'BROWSER_DOWNLOADING' }).hint).toContain('Escanea')
    expect(sessionStatusView({ phase: 'error', status: 'disconnected', failureKind: 'BROWSER_UNAVAILABLE' }).hint).toContain('Google Chrome')
  })
})
