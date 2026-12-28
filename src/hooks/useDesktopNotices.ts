'use client'

import {
 useCallback, useEffect, useState, useSyncExternalStore 
} from 'react'

export type DesktopNoticeKind = 'sales' | 'refunds' | 'cash' | 'stock' | 'payables' | 'whatsapp'
export interface DesktopNoticeState { supported: boolean, enabled: boolean, kinds: Record<DesktopNoticeKind, boolean> }

export interface DesktopNotice {
  kind: DesktopNoticeKind
  /** Identifica el hecho: el proceso principal no lo repite. */
  key: string
  title: string
  body: string
  /** Ruta interna que se abre al pulsar el aviso. */
  path: string
}

/** Puente del preload (`window.posNotices`); solo existe en la aplicación de escritorio. */
export interface DesktopNoticesBridge {
  getState: () => Promise<DesktopNoticeState>
  setEnabled: (enabled: boolean) => Promise<DesktopNoticeState>
  setKind: (kind: DesktopNoticeKind, enabled: boolean) => Promise<DesktopNoticeState>
  notify: (notice: DesktopNotice) => Promise<boolean>
  test: () => Promise<boolean>
  onOpen: (callback: (path: string) => void) => () => void
}

export const desktopNotices = (): DesktopNoticesBridge | undefined =>
  typeof window === 'undefined' ? undefined : (window as Window & { posNotices?: DesktopNoticesBridge }).posNotices

/** Informa un hecho al proceso principal; en el navegador no hace nada y un fallo nunca afecta a la operación. */
export const notifyDesktop = (notice: DesktopNotice): void => {
  void desktopNotices()?.notify({ ...notice, title: notice.title.slice(0, 80), body: notice.body.slice(0, 200) }).catch(() => undefined)
}

// Compartido: el encabezado y la pantalla de configuración muestran el mismo interruptor.
let current: DesktopNoticeState | null = null
const listeners = new Set<() => void>()
const publish = (next: DesktopNoticeState): void => {
  current = next
  listeners.forEach(listener => { listener() })
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const noSubscription = (): (() => void) => () => undefined

export interface UseDesktopNoticesReturn {
  /** false en el navegador: allí aplica Web Push. */
  isDesktop: boolean
  state: DesktopNoticeState | null
  busy: boolean
  error: string | null
  setEnabled: (enabled: boolean) => Promise<void>
  setKind: (kind: DesktopNoticeKind, enabled: boolean) => Promise<void>
  sendTest: () => Promise<void>
}

/** Avisos nativos de la aplicación de escritorio, por equipo. */
export const useDesktopNotices = (): UseDesktopNoticesReturn => {
  const isDesktop = useSyncExternalStore(noSubscription, () => desktopNotices() !== undefined, () => false)
  const state = useSyncExternalStore(subscribe, () => current, () => null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    desktopNotices()?.getState().then(publish).catch(() => {
      if (active) {setError('No se pudo consultar el estado de los avisos.')}
    })
    return () => { active = false }
  }, [])

  const run = useCallback(async (action: (bridge: DesktopNoticesBridge) => Promise<void>, message: string): Promise<void> => {
    const bridge = desktopNotices()
    if (!bridge) {return}
    setBusy(true)
    setError(null)
    try {
      await action(bridge)
    } catch {
      setError(message)
    } finally {
      setBusy(false)
    }
  }, [])

  const setEnabled = useCallback((enabled: boolean) => run(
    async bridge => { publish(await bridge.setEnabled(enabled)) },
    'No se pudo guardar el cambio. Inténtalo de nuevo.'
  ), [run])

  const setKind = useCallback((kind: DesktopNoticeKind, enabled: boolean) => run(
    async bridge => { publish(await bridge.setKind(kind, enabled)) },
    'No se pudo guardar el cambio. Inténtalo de nuevo.'
  ), [run])

  const sendTest = useCallback(() => run(
    async bridge => { if (!await bridge.test()) {throw new Error('not shown')} },
    'No se pudo mostrar el aviso de prueba.'
  ), [run])

  return { isDesktop, state, busy, error, setEnabled, setKind, sendTest }
}
