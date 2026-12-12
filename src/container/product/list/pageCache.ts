import type { WatchQueryFetchPolicy } from '@apollo/client'

/** Tiempo durante el que una página ya pedida al servidor se sirve solo desde la caché de Apollo. */
export const PAGE_FRESH_MS = 30_000

/** Máximo de páginas registradas; al superarlo se descartan las más antiguas. */
const MAX_TRACKED_PAGES = 200

export interface PageFreshness {
  /** Clave estable de una página: tienda + variables de la consulta. */
  keyOf: (scope: string | undefined, variables: Record<string, unknown> | undefined) => string
  isFresh: (key: string, now?: number) => boolean
  markFresh: (key: string, now?: number) => void
  forget: (key: string) => void
  /** Tras una mutación, ninguna página en caché es confiable: se revalidan al volver a ellas. */
  invalidateAll: () => void
  /**
   * Política de la siguiente petición: 'cache-first' si la página se pidió hace menos de
   * PAGE_FRESH_MS (sin red), si no 'cache-and-network' (pinta la caché y revalida).
   */
  policyFor: (key: string, now?: number) => WatchQueryFetchPolicy
}

/** Serializa con claves ordenadas y sin undefined, para que el mismo filtro dé la misma clave. */
const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) {return `[${value.map(stableStringify).join(',')}]`}
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

export const createPageFreshness = (ttlMs = PAGE_FRESH_MS): PageFreshness => {
  const fetchedAt = new Map<string, number>()

  const isFresh = (key: string, now = Date.now()): boolean => {
    const at = fetchedAt.get(key)
    return at !== undefined && now - at < ttlMs
  }

  const markFresh = (key: string, now = Date.now()): void => {
    fetchedAt.delete(key)
    fetchedAt.set(key, now)
    if (fetchedAt.size > MAX_TRACKED_PAGES) {
      const oldest = fetchedAt.keys().next().value
      if (oldest !== undefined) {fetchedAt.delete(oldest)}
    }
  }

  return {
    keyOf: (scope, variables) => `${scope ?? ''}|${stableStringify(variables ?? {})}`,
    isFresh,
    markFresh,
    forget: key => { fetchedAt.delete(key) },
    invalidateAll: () => { fetchedAt.clear() },
    policyFor: (key, now = Date.now()) => {
      if (isFresh(key, now)) {return 'cache-first'}
      markFresh(key, now)
      return 'cache-and-network'
    }
  }
}

/** Registro compartido del listado de productos (sobrevive a desmontar la vista). */
export const productPagesFreshness = createPageFreshness()
