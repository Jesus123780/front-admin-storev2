'use client'

import { useEffect, useState } from 'react'

/**
 * Origen para enlaces que se abren desde OTRO dispositivo (p. ej. un QR escaneado
 * con el teléfono). `localhost` solo funciona en este equipo, así que se cambia por
 * la dirección de la red local cuando se conoce.
 */

const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)$/i

export const isLoopbackHost = (hostname: string): boolean => LOOPBACK.test(hostname.trim())

const normalizeOrigin = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.trim() === '') {return null}
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {return null}
    return url.origin
  } catch {
    return null
  }
}

/**
 * Origen a compartir.
 * @param input - Origen actual y direcciones de red conocidas.
 * @param input.origin - `window.location.origin`.
 * @param input.hostname - `window.location.hostname`.
 * @param input.lanOrigin - Dirección de red informada por el escritorio o por el servidor.
 * @returns El origen actual si ya es alcanzable desde la red; si es localhost, la dirección de red (o el mismo localhost si no se conoce).
 */
export const resolveShareOrigin = ({ origin, hostname, lanOrigin }: {
  origin: string
  hostname: string
  lanOrigin?: string | null
}): { origin: string, reachable: boolean } => {
  if (!isLoopbackHost(hostname)) {return { origin, reachable: true }}
  const lan = normalizeOrigin(lanOrigin)
  return lan ? { origin: lan, reachable: true } : { origin, reachable: false }
}

interface DesktopRuntime {
  getEndpoints?: () => Promise<{ lanUrl?: string | null } | null>
}

/** Dirección de red de esta app: el escritorio la publica; en web/dev la calcula el servidor. */
const fetchLanOrigin = async (): Promise<string | null> => {
  const desktop = (window as unknown as { posRuntime?: DesktopRuntime }).posRuntime
  if (typeof desktop?.getEndpoints === 'function') {
    // Con escritorio manda su respuesta: null significa «acceso por red desactivado».
    const endpoints = await desktop.getEndpoints()
    return normalizeOrigin(endpoints?.lanUrl)
  }
  const response = await fetch('/api/runtime/lan-origin', { cache: 'no-store', credentials: 'same-origin' })
  if (!response.ok) {return null}
  const body = await response.json() as { origin?: unknown }
  return normalizeOrigin(body?.origin)
}

/**
 * Origen para compartir enlaces de esta app con otros dispositivos.
 * @returns `origin` (null hasta montar en el navegador) y `reachable` (false si sigue siendo localhost).
 */
export const useShareOrigin = (): { origin: string | null, reachable: boolean } => {
  const [state, setState] = useState<{ origin: string | null, reachable: boolean }>({ origin: null, reachable: true })

  useEffect(() => {
    const { origin, hostname } = window.location
    const initial = resolveShareOrigin({ origin, hostname })
    setState(initial)
    if (initial.reachable) {return undefined}

    let cancelled = false
    fetchLanOrigin()
      .then((lanOrigin) => {
        if (!cancelled) {setState(resolveShareOrigin({ origin, hostname, lanOrigin }))}
      })
      .catch(() => {
        // Sin dirección de red: se conserva localhost y la pantalla lo avisa.
      })
    return () => { cancelled = true }
  }, [])

  return state
}
