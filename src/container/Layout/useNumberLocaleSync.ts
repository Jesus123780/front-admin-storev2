'use client'

import {
  DEFAULT_NUMBER_CURRENCY,
  DEFAULT_NUMBER_LOCALE,
  isNumberCurrency,
  isNumberLocale,
  setNumberCurrency,
  setNumberLocale
} from 'pkg-components'
import {
 useEffect, useMemo, useState 
} from 'react'

import { useStoreSettings } from '../../hooks/useAppSettings'

const CACHE_KEY = 'app.numberFormat'

interface Cached { locale?: string, currency?: string }

const readCached = (): Cached => {
  try {
    if (typeof window === 'undefined') { return {} }
    const raw = window.localStorage.getItem(CACHE_KEY)
    return raw ? JSON.parse(raw) as Cached : {}
  } catch { return {} }
}

/**
 * Aplica a toda la app el "Formato numérico" y la "Moneda" de la configuración
 * de la tienda. Los fija en pkg-components antes de que rendericen los hijos,
 * así todos los `numberFormat` / `formatNumber` los usan. Mientras carga la
 * configuración usa el último valor conocido (localStorage, leído tras montar).
 * @param idStore tienda activa; vacío = no consulta
 * @returns clave `locale|moneda`, útil como `key` para repintar la vista al cambiarlos
 */
export const useNumberLocaleSync = (idStore?: string | null): string => {
  const { settings, loading } = useStoreSettings({ skip: !idStore })
  const ready = Boolean(idStore) && !loading
  // La caché se lee tras montar: el primer render del cliente debe coincidir con el
  // HTML del servidor (valores por defecto) para no romper la hidratación.
  const [cached, setCached] = useState<Cached>({})
  useEffect(() => { setCached(readCached()) }, [])
  const localeSource = ready ? settings.numberFormat : cached.locale ?? DEFAULT_NUMBER_LOCALE
  const currencySource = ready ? settings.currency : cached.currency ?? DEFAULT_NUMBER_CURRENCY

  // Se fija durante el render (antes que los hijos). En el servidor no se toca el
  // estado global: el proceso de Next es compartido entre peticiones y tiendas.
  const key = useMemo(() => {
    if (typeof window === 'undefined') {
      return `${isNumberLocale(localeSource) ? localeSource : DEFAULT_NUMBER_LOCALE}|${isNumberCurrency(currencySource) ? currencySource : DEFAULT_NUMBER_CURRENCY}`
    }
    return `${setNumberLocale(localeSource)}|${setNumberCurrency(currencySource)}`
  }, [localeSource, currencySource])

  useEffect(() => {
    const [locale, currency] = key.split('|')
    try { window.localStorage.setItem(CACHE_KEY, JSON.stringify({ locale, currency })) } catch { /* modo privado */ }
  }, [key])

  return key
}
