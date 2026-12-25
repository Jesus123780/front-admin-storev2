'use client'

import { ConfigurationScope, useGetConfigurations } from 'npm-pkg-hook'
import { useContext, useEffect } from 'react'

import { Context } from '../../context/Context'
import {
  applyVisualPreferences,
  cacheVisualPreferences,
  DEFAULT_VISUAL_PREFERENCES,
  normalizeVisualPreferences,
  VISUAL_PREFERENCES_EVENT,
  type VisualPreferences
} from '../../utils/preferences/userPreferences'
import { USER_PREFERENCES_COMPONENT } from '../configuration/profile/schema'

/**
 * Applies the signed-in user's visual preferences (text size, density,
 * reduced motion, notice position) to the whole app. Mounted only inside the private layout:
 * on sign-out it unmounts and the defaults come back.
 */
export const UserPreferencesSync = () => {
  const { setToastPosition } = useContext(Context)
  const { configurations, loading, refetch } = useGetConfigurations({
    scope: ConfigurationScope.USER,
    componentName: USER_PREFERENCES_COMPONENT
  })

  // The list query is cache-first and not keyed by user: revalidate.
  useEffect(() => { void refetch() }, [refetch])

  useEffect(() => {
    const values: Record<string, unknown> = {}
    for (const item of configurations as Array<{ key: string, value: unknown }>) {
      values[item.key] = item.value
    }
    // Before the first server response keep what the boot script applied.
    if ((configurations as unknown[]).length === 0 && loading) {return}
    const preferences = normalizeVisualPreferences(values)
    applyVisualPreferences(preferences)
    cacheVisualPreferences(preferences)
    setToastPosition(preferences.toastPosition)
  }, [configurations, loading, setToastPosition])

  // Instant preview from the settings page (before/without a refetch).
  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<VisualPreferences>).detail
      if (detail) {
        applyVisualPreferences(detail)
        cacheVisualPreferences(detail)
        setToastPosition(detail.toastPosition)
      }
    }
    window.addEventListener(VISUAL_PREFERENCES_EVENT, onChange)
    return () => {
      window.removeEventListener(VISUAL_PREFERENCES_EVENT, onChange)
      applyVisualPreferences(null)
      setToastPosition(DEFAULT_VISUAL_PREFERENCES.toastPosition)
    }
  }, [setToastPosition])

  return null
}
