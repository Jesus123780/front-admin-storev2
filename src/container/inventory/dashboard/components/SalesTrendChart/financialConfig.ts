import type { DashboardMetricUnit } from 'npm-pkg-hook'
import { TREND_COLORS } from 'pkg-components'

type Dash = 'solid' | 'dashed' | 'dotted'

/** Today's view: only the net sales line. */
export const FINANCIAL_DEFAULT_SELECTION: readonly string[] = ['net_sales']

/** Most metrics a user can keep selected (each unit family is further capped per chart). */
export const FINANCIAL_MAX_SELECTED = 12

export const FINANCIAL_PAGE_SIZE = 10

const KNOWN_STYLE: Readonly<Record<string, { color: string, dash: Dash }>> = {
  net_sales: { color: TREND_COLORS.green, dash: 'solid' },
  gross_sales: { color: TREND_COLORS.blue, dash: 'dashed' },
  revenue_ex_tax: { color: TREND_COLORS.navy, dash: 'solid' },
  discounts: { color: TREND_COLORS.amber, dash: 'dashed' },
  refunds: { color: TREND_COLORS.red, dash: 'dotted' },
  sale_corrections: { color: TREND_COLORS.pink, dash: 'dotted' },
  orders: { color: TREND_COLORS.slate, dash: 'solid' },
  units_sold: { color: TREND_COLORS.sky, dash: 'dashed' },
  average_ticket: { color: TREND_COLORS.navy, dash: 'solid' },
  tax_collected: { color: TREND_COLORS.violet, dash: 'dotted' },
  cogs: { color: TREND_COLORS.slate, dash: 'solid' },
  net_cogs: { color: TREND_COLORS.amber, dash: 'solid' },
  gross_profit: { color: TREND_COLORS.sky, dash: 'solid' },
  gross_margin: { color: TREND_COLORS.violet, dash: 'solid' },
  markup: { color: TREND_COLORS.pink, dash: 'dashed' }
}

const FALLBACK_COLORS = [
  TREND_COLORS.blue,
  TREND_COLORS.violet,
  TREND_COLORS.amber,
  TREND_COLORS.sky,
  TREND_COLORS.pink,
  TREND_COLORS.slate,
  TREND_COLORS.navy,
  TREND_COLORS.green
]
const FALLBACK_DASHES: readonly Dash[] = ['solid', 'dashed', 'dotted']

/**
 * Visual identity of a catalog metric. Color follows the metric, never its
 * position; metrics without a fixed style get a stable one derived from the id,
 * and the stroke pattern backs the color up.
 *
 * @param id - Catalog metric id.
 * @returns Color and stroke pattern.
 */
export const financialMetricStyle = (id: string): { color: string, dash: Dash } => {
  const known = KNOWN_STYLE[id]
  if (known) {return known}
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {hash = (hash * 31 + id.charCodeAt(index)) % 9973}
  return { color: FALLBACK_COLORS[hash % FALLBACK_COLORS.length], dash: FALLBACK_DASHES[Math.floor(hash / 7) % FALLBACK_DASHES.length] }
}

export const FINANCIAL_UNIT_CHART_LABEL: Record<DashboardMetricUnit, string> = {
  MONEY: 'Gráfica de dinero',
  COUNT: 'Gráfica de cantidades',
  PERCENT: 'Gráfica de porcentajes'
}

/**
 * Local storage key of the metric selection, scoped to store and user so one
 * person's choice never leaks into another's session.
 *
 * @param storeId - Store (tenant) id.
 * @param userId - Session user id.
 * @returns The key.
 */
export const financialStorageKey = (storeId: string, userId: string): string =>
  `sales-trend-metrics:${storeId}:${userId}`

/**
 * Reads the persisted selection; anything malformed is ignored.
 *
 * @param key - Storage key (null without store/user).
 * @returns Metric ids, or null when nothing valid is stored.
 */
export const readStoredSelection = (key: string | null): string[] | null => {
  if (!key || typeof window === 'undefined') {return null}
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? 'null')
    if (!Array.isArray(parsed)) {return null}
    const ids = parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
    return Array.from(new Set(ids)).slice(0, FINANCIAL_MAX_SELECTED)
  } catch {
    return null
  }
}

/**
 * Persists the selection. A full or blocked storage must not break the chart.
 *
 * @param key - Storage key (null without store/user).
 * @param ids - Metric ids in order.
 */
export const writeStoredSelection = (key: string | null, ids: readonly string[]): void => {
  if (!key || typeof window === 'undefined') {return}
  try {
    window.localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    // Persistence is a convenience; the selection still works for the session.
  }
}
