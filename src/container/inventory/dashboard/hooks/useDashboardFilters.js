'use client'

import {
 useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import { DEFAULT_TIMEZONE } from '../utils/format'
import {
 buildPeriodFilter, getPeriodLabel, getTodayInTimezone 
} from '../utils/period'

/**
 * Single source of truth for the dashboard's filter state.
 *
 * Holds the *source* state (preset, anchor date, custom range, category filter,
 * timezone) and derives everything else (the GraphQL filter object, period
 * label, active-filter chips) during render — never duplicated in extra state.
 *
 * @param {{ timezone?: string }} [options] - Initial configuration (business IANA timezone).
 * @returns Filter state and actions for the dashboard widgets.
 */
export const useDashboardFilters = ({ timezone = DEFAULT_TIMEZONE } = {}) => {
  const todayRef = useRef(getTodayInTimezone(timezone))

  const [preset, setPreset] = useState('day')
  const [referenceDate, setReferenceDateValue] = useState(todayRef.current)
  const followsToday = useRef(true)
  const [customRange, setCustomRange] = useState(null)
  const [categoryIds, setCategoryIds] = useState([])

  // Keep a dashboard left open overnight on the merchant's current day. A date
  // explicitly chosen by the user remains fixed, even when the local day changes.
  useEffect(() => {
    const syncToday = () => {
      const next = getTodayInTimezone(timezone)
      const previous = todayRef.current
      if (next === previous) {return}
      todayRef.current = next
      if (followsToday.current) {setReferenceDateValue(next)}
    }
    syncToday()
    const timer = window.setInterval(syncToday, 60_000)
    document.addEventListener('visibilitychange', syncToday)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', syncToday)
    }
  }, [timezone])

  /** A calendar selection is fixed, even when the selected date happens to be today. */
  const setReferenceDate = useCallback((date) => {
    followsToday.current = false
    setReferenceDateValue(date)
  }, [])

  /**
   * Applies a quick preset (day/15-days/month), clearing any custom range.
   */
  const selectPreset = useCallback((nextPreset) => {
    setPreset(nextPreset)
    setCustomRange(null)
  }, [])

  /**
   * Applies a confirmed custom range (from/to as YYYY-MM-DD).
   */
  const applyCustomRange = useCallback((range) => {
    if (!range?.from || !range?.to) {return}
    setCustomRange({ from: range.from, to: range.to })
    setPreset('custom')
  }, [])

  /**
   * Toggles a category id in the active category filter.
   */
  const toggleCategory = useCallback((categoryId) => {
    setCategoryIds((prev) =>
      prev.includes(categoryId) ? prev.filter((id) => id !== categoryId) : [...prev, categoryId]
    )
  }, [])

  /** Resets every filter to its default state. */
  const clearFilters = useCallback(() => {
    const today = getTodayInTimezone(timezone)
    todayRef.current = today
    setPreset('day')
    followsToday.current = true
    setReferenceDateValue(today)
    setCustomRange(null)
    setCategoryIds([])
  }, [timezone])

  const periodState = useMemo(
    () => ({ preset, referenceDate, customRange, timezone }),
    [preset, referenceDate, customRange, timezone]
  )

  // Derived GraphQL filter. Stable reference while inputs are unchanged, so
  // widgets don't refetch on unrelated re-renders.
  const filter = useMemo(() => {
    const period = buildPeriodFilter(periodState)
    return {
      ...period,
      ...(categoryIds.length > 0 ? { categoryIds } : {})
    }
  }, [periodState, categoryIds])

  const periodLabel = useMemo(() => getPeriodLabel(periodState), [periodState])

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (preset !== 'day') {count += 1}
    if (categoryIds.length > 0) {count += 1}
    return count
  }, [preset, categoryIds])

  return {
    // source state
    preset,
    referenceDate,
    customRange,
    categoryIds,
    timezone,
    // derived
    filter,
    periodLabel,
    activeFilterCount,
    // actions
    selectPreset,
    setReferenceDate,
    applyCustomRange,
    toggleCategory,
    clearFilters
  }
}
