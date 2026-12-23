/**
 * Formatting helpers for the commercial dashboard. These centralize locale and
 * currency handling so widgets never implement ad-hoc number/date formatting.
 *
 * Monetary labels use Colombian separators and the configured currency.
 */

import { getDateFormatter, toDate } from 'npm-pkg-hook'
import {
  formatExactMoney,
  formatNumber as formatLocaleNumber,
  getCurrencySymbol as getStoreCurrencySymbol,
  getNumberCurrency,
  getNumberLocale
} from 'pkg-components'

/** Locale/currency activos de la tienda (getters: cambian con la configuración). */
export const getDefaultLocale = () => getNumberLocale()
export const getDefaultCurrency = () => getNumberCurrency()
/** @deprecated usar getDefaultCurrency(); se conserva por compatibilidad. */
export const DEFAULT_CURRENCY = undefined
export const DEFAULT_TIMEZONE = 'America/Bogota'

/**
 * Returns the display symbol for a currency code (defaults to the store currency).
 *
 * @param {string} [currency] - ISO 4217 currency code.
 * @returns {string} The currency symbol.
 */
export const getCurrencySymbol = (currency) => getStoreCurrencySymbol(currency ?? getNumberCurrency())

/**
 * Coerces any input into a finite number (0 when invalid), so formatting never
 * throws or shows NaN.
 *
 * @param {number|string} value - Raw value.
 * @returns {number} A finite number.
 */
const toSafeNumber = (value) => {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}

/**
 * Formats a monetary value with Colombian separators and the store currency.
 *
 * @param {number|string} value - Numeric amount or exact decimal.
 * @param {object} [options] - Overrides.
 * @param {string} [options.currency] - ISO 4217 currency code.
 * @returns {string} Formatted currency string (empty-safe).
 */
export const formatCurrency = (value, options = {}) => {
  const { currency } = options
  if (typeof value === 'string') {
    return formatExactMoney(value, { locale: 'es-CO', currency, hideZeroCents: false })
  }
  return new Intl.NumberFormat('es-CO', {
    currencyDisplay: 'narrowSymbol',
    style: 'currency',
    currency: currency ?? getNumberCurrency(),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(toSafeNumber(value)).replace(/\u00a0/g, ' ')
}

/**
 * Formats a plain number with two decimals and the store separators.
 *
 * @param {number} value - Numeric value.
 * @returns {string} Grouped number string.
 */
export const formatNumber = (value) => {
  return formatLocaleNumber(toSafeNumber(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Formats an integer count (no decimals) — for pedidos, productos, clientes.
 *
 * @param {number} value - Integer-like value.
 * @returns {string} Grouped integer string.
 */
export const formatCount = (value) => {
  return formatLocaleNumber(Math.round(toSafeNumber(value)), { maximumFractionDigits: 0 })
}

/**
 * Abbreviates large numbers (1.2K, 3.4M) while keeping small ones intact.
 *
 * @param {number} value - Numeric value.
 * @returns {string} Compact number string.
 */
export const formatCompact = (value) => {
  return formatLocaleNumber(toSafeNumber(value), { notation: 'compact', maximumFractionDigits: 1 })
}

/**
 * Formats an ISO UTC timestamp as a date in the business timezone.
 *
 * @param {string|number|Date} value - ISO/epoch/Date value.
 * @param {object} [options] - Overrides.
 * @param {string} [options.locale] - BCP-47 locale.
 * @param {string} [options.timezone] - IANA timezone.
 * @param {Intl.DateTimeFormatOptions} [options.dateStyleOptions] - Intl options.
 * @returns {string} Formatted date, or '—' when invalid.
 */
export const formatDate = (value, options = {}) => {
  const { settings } = getDateFormatter()
  const {
    locale = settings.locale,
    timezone = settings.timezone,
    dateStyleOptions = { day: '2-digit', month: 'short' }
  } = options
  const date = toDate(value)
  if (!date) {return '—'}
  try {
    return new Intl.DateTimeFormat(locale, { timeZone: timezone, ...dateStyleOptions }).format(date)
  } catch {
    return '—'
  }
}

/**
 * Formats a percentage change with sign, handling null/unknown gracefully.
 *
 * @param {number|null|undefined} value - Percentage (already computed).
 * @param {object} [options] - Overrides.
 * @param {number} [options.precision] - Decimal places.
 * @returns {string} e.g. "+12.5%", "-3%", or "Sin datos" when null.
 */
export const formatPercentage = (value, options = {}) => {
  const { precision = 1 } = options
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'Sin datos'
  }
  const numeric = Number(value)
  const sign = numeric > 0 ? '+' : ''
  return `${sign}${formatLocaleNumber(numeric, { minimumFractionDigits: precision, maximumFractionDigits: precision })}%`
}

/**
 * Human-readable label describing what a KPI comparison measures.
 *
 * @param {('day'|'15-days'|'month'|'custom')} [preset] - Active period preset.
 * @returns {string} Comparison description for tooltips/subtitles.
 */
export const getComparisonLabel = (preset) => {
  switch (preset) {
    case 'day':
      return 'vs. día anterior'
    case '15-days':
      return 'vs. 15 días previos'
    case 'month':
      return 'vs. mes anterior'
    case 'custom':
      return 'vs. periodo anterior equivalente'
    default:
      return 'vs. periodo anterior'
  }
}
