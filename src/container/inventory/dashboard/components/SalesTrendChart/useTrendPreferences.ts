import {
  SALES_METRIC_IDS, type SalesMetricId, type SalesTrendMode, useUser
} from 'npm-pkg-hook'
import { useCallback, useMemo, useState } from 'react'

import { useAccess } from '../../../../../context/AccessContext'
import type { GranularityChoice } from './config'

/** How a person reads the sales trend. The period is not part of it: opening the dashboard always starts on its own. */
export interface TrendPreferences {
  active: readonly SalesMetricId[]
  compare: boolean
  average: boolean
  mode: SalesTrendMode
  granularity: GranularityChoice
}

export const DEFAULT_PREFERENCES: TrendPreferences = {
  active: ['net'], compare: false, average: false, mode: 'interval', granularity: 'auto'
}

/** Changes with the shape: an older one is ignored instead of being misread. */
const VERSION = 1
const GRANULARITIES: readonly GranularityChoice[] = ['auto', 'hour', 'day', 'week', 'month']

const storageKeyOf = (storeId: string, userId: string, screen: string): string => `sales-trend-view:${storeId}:${userId}:${screen}`

/**
 * Reads the saved view field by field: a damaged one falls back to its default.
 * @param key - Storage key (null without store or user).
 * @returns A complete, valid view.
 */
export const readPreferences = (key: string | null): TrendPreferences => {
  if (!key || typeof window === 'undefined') {return DEFAULT_PREFERENCES}
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? 'null') as Partial<Record<string, unknown>> | null
    if (!saved || typeof saved !== 'object' || saved.version !== VERSION) {return DEFAULT_PREFERENCES}
    const active = Array.isArray(saved.active)
      ? Array.from(new Set(saved.active)).filter((id): id is SalesMetricId => SALES_METRIC_IDS.includes(id as SalesMetricId))
      : []
    return {
      active: active.length > 0 ? active : DEFAULT_PREFERENCES.active,
      compare: saved.compare === true,
      average: saved.average === true,
      mode: saved.mode === 'cumulative' ? 'cumulative' : 'interval',
      granularity: GRANULARITIES.find((item) => item === saved.granularity) ?? 'auto'
    }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

const write = (key: string | null, view: TrendPreferences | null): void => {
  if (!key || typeof window === 'undefined') {return}
  try {
    if (view) {window.localStorage.setItem(key, JSON.stringify({ version: VERSION, ...view }))}
    else {window.localStorage.removeItem(key)}
  } catch {
    // A full or blocked storage only loses the convenience: the view works for the session.
  }
}

/**
 * View of the sales trend, saved per store, user and screen (the yearly report and the dashboard are read differently).
 *
 * @param screen - Screen that shows the trend.
 * @returns The view, a function to change part of it, one to restore it and whether it differs from the default.
 */
export const useTrendPreferences = (screen = 'dashboard') => {
  const { storeId } = useAccess()
  const [sessionUser] = useUser('')
  const userId = (sessionUser as { id?: string | null } | null | undefined)?.id
  const key = storeId && userId ? storageKeyOf(storeId, userId, screen) : null

  const saved = useMemo(() => readPreferences(key), [key])
  // The change belongs to the store and user who made it: another scope reads its own view.
  const [chosen, setChosen] = useState<{ key: string | null, view: TrendPreferences } | null>(null)
  const view = chosen && chosen.key === key ? chosen.view : saved

  const change = useCallback((patch: Partial<TrendPreferences>) => {
    const next = { ...view, ...patch }
    setChosen({ key, view: next })
    write(key, next)
  }, [key, view])

  const restore = useCallback(() => {
    setChosen({ key, view: DEFAULT_PREFERENCES })
    write(key, null)
  }, [key])

  const customized = view.compare || view.average || view.mode !== 'interval' || view.granularity !== 'auto' ||
    view.active.join() !== DEFAULT_PREFERENCES.active.join()

  return { view, change, restore, customized }
}
