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
 * @param input.plainOrigin - Dirección http de esta misma app cuando la página se abrió por su https de red local.
 * @returns El origen actual si ya es alcanzable desde la red; si es localhost, la dirección de red (o el mismo localhost si no se conoce).
 */
export const resolveShareOrigin = ({ origin, hostname, lanOrigin, plainOrigin }: {
  origin: string
  hostname: string
  lanOrigin?: string | null
  plainOrigin?: string | null
}): { origin: string, reachable: boolean } => {
  if (!isLoopbackHost(hostname)) {
    // El https de la red local usa un certificado propio: quien abra un enlace compartido vería
    // un aviso de seguridad. Se comparte la dirección http del mismo equipo.
    const plain = normalizeOrigin(plainOrigin)
    if (plain && origin.startsWith('https://') && plain.startsWith('http://') && new URL(plain).hostname === hostname) {
      return { origin: plain, reachable: true }
    }
    return { origin, reachable: true }
  }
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
  // A failed query is not «no network»: the screen explains each case differently.
  if (!response.ok) {throw new Error(`lan-origin ${response.status}`)}
  const body = await response.json() as { origin?: unknown }
  return normalizeOrigin(body?.origin)
}

/**
 * - pending: aún se consulta;
 * - ready: `origin` se puede abrir desde la red local;
 * - unavailable: el acceso por red está desactivado o el equipo no tiene red local;
 * - failed: no se pudo consultar la dirección.
 */
export type ShareOriginStatus = 'pending' | 'ready' | 'unavailable' | 'failed'

export interface ShareOriginState {
  origin: string | null
  reachable: boolean
  status: ShareOriginStatus
}

/**
 * Origen para compartir enlaces de esta app con otros dispositivos.
 * @returns `origin` (null hasta montar en el navegador), `reachable` (false si sigue siendo localhost) y `status`.
 */
export const useShareOrigin = (): ShareOriginState => {
  const [state, setState] = useState<ShareOriginState>({ origin: null, reachable: true, status: 'pending' })

  useEffect(() => {
    const { origin, hostname } = window.location
    const plainOrigin = (window as Window & { __POS_RUNTIME__?: { plainOrigin?: string } }).__POS_RUNTIME__?.plainOrigin
    const initial = resolveShareOrigin({ origin, hostname, plainOrigin })
    if (initial.reachable) {
      setState({ ...initial, status: 'ready' })
      return undefined
    }
    setState({ ...initial, status: 'pending' })

    let cancelled = false
    fetchLanOrigin()
      .then((lanOrigin) => {
        if (cancelled) {return}
        const resolved = resolveShareOrigin({ origin, hostname, lanOrigin })
        setState({ ...resolved, status: resolved.reachable ? 'ready' : 'unavailable' })
      })
      .catch(() => {
        // Se conserva localhost (no alcanzable) y la pantalla explica que la consulta falló.
        if (!cancelled) {setState({ ...initial, status: 'failed' })}
      })
    return () => { cancelled = true }
  }, [])

  return state
}
