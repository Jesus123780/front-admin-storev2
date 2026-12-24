'use client'

import { ConfigurationScope, useGetConfigurations } from 'npm-pkg-hook'
import { useMemo } from 'react'

import {
  STORE_SETTINGS_COMPONENT,
  STORE_SETTINGS_DEFAULTS
} from '../container/configuration/general/schema'
import {
  normalizeStartPage,
  USER_PREFERENCES_COMPONENT,
  USER_PREFERENCES_DEFAULTS
} from '../container/configuration/profile/schema'

/** Effective store-wide settings (readable by every member, writable by the owner). */
/** Zona por defecto del comercio cuando la configuración regional no la trae. */
export const DEFAULT_TIME_ZONE = 'America/Bogota'

export interface StoreSettings {
  currency: string
  numberFormat: string
  dateFormat: string
  timezone: string
  pricesIncludeTax: boolean
  /** Módulo de impuestos (false: nada cambia hasta activarlo). */
  taxEnabled: boolean
  /** RESTAURANT_INC | RETAIL_IVA */
  taxActivity: string | null
  /** Categoría que heredan los productos sin taxCode. */
  taxDefaultCode: string | null
  deliveryTaxable: boolean
  requireClientOnSale: boolean
  maxDiscountPercent: number
  suggestedTipPercent: number
  /** Sentido que la caja propone al redondear efectivo: DOWN a favor del cliente, UP a favor del comercio. */
  cashRoundingDirection: 'DOWN' | 'UP'
  autoAcceptOrders: boolean
  defaultPrepTimeMinutes: number
  orderCancelWindowMinutes: number
  newOrderSound: boolean
  /** Interruptor del comercio para los anuncios por voz de la caja. */
  checkoutVoice: boolean
  lowStockThreshold: number
  notifyLowStock: boolean
  trackStockMovements: boolean
  receiptShowLogo: boolean
  receiptAutoPrint: boolean
  receiptCopies: number
  receiptHeader: string
  receiptFooter: string
  cashRequireOpening: boolean
  cashBlindClose: boolean
  cashMaxDifference: number
}

/** Personal preferences of the signed-in user. */
export interface UserPreferences {
  language: string
  startPage: string
  openInDesktop: boolean
  fontScale: string
  density: string
  reduceMotion: boolean
  tablePageSize: string
  confirmBeforeDelete: boolean
  keyboardShortcuts: boolean
  soundEnabled: boolean
  soundVolume: number
  /** Lee en voz alta total, pago confirmado, cambio y cobros pendientes en la caja. */
  voiceAnnouncements: boolean
  toastPosition: string
  showOrderToasts: boolean
  quietHoursEnabled: boolean
  quietHoursFrom: string
  quietHoursTo: string
}

/**
 * Merges stored values over the defaults, ignoring unknown keys and values
 * whose type does not match the default (corrupt or legacy data).
 */
export const mergeWithDefaults = <T>(
  defaults: Record<string, unknown>,
  stored: ReadonlyArray<{ key: string, value: unknown }>
): T => {
  const result: Record<string, unknown> = { ...defaults }
  for (const { key, value } of stored) {
    if (!(key in defaults) || value === null || value === undefined) {continue}
    if (typeof value !== typeof defaults[key]) {continue}
    result[key] = value
  }
  return result as T
}

const useScopedValues = <T>(
  scope: ConfigurationScope,
  componentName: string,
  defaults: Record<string, unknown>,
  skip: boolean
) => {
  const { configurations, loading } = useGetConfigurations({
    scope,
    componentName,
    skip,
    fetchPolicy: 'cache-and-network'
  })
  const settings = useMemo(
    () => mergeWithDefaults<T>(defaults, configurations as Array<{ key: string, value: unknown }>),
    [configurations, defaults]
  )
  return { settings, loading: loading && (configurations as unknown[]).length === 0 }
}

export const useStoreSettings = ({ skip = false }: { skip?: boolean } = {}) =>
  useScopedValues<StoreSettings>(ConfigurationScope.STORE, STORE_SETTINGS_COMPONENT, STORE_SETTINGS_DEFAULTS, skip)

export const useUserPreferences = ({ skip = false }: { skip?: boolean } = {}) => {
  const { settings, loading } = useScopedValues<UserPreferences>(
    ConfigurationScope.USER,
    USER_PREFERENCES_COMPONENT,
    USER_PREFERENCES_DEFAULTS,
    skip
  )
  const normalized = useMemo(
    () => ({ ...settings, startPage: normalizeStartPage(settings.startPage) }),
    [settings]
  )
  return { settings: normalized, loading }
}

const toMinutes = (time: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time)
  if (!match) {return null}
  return Number(match[1]) * 60 + Number(match[2])
}

/** True when `now` falls inside [from, to), supporting ranges past midnight. */
export const isWithinQuietHours = (from: string, to: string, now: Date = new Date()): boolean => {
  const start = toMinutes(from)
  const end = toMinutes(to)
  if (start === null || end === null || start === end) {return false}
  const current = now.getHours() * 60 + now.getMinutes()
  return start < end
    ? current >= start && current < end
    : current >= start || current < end
}
