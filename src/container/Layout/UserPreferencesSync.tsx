'use client'

import { ConfigurationScope, useGetConfigurations } from 'npm-pkg-hook'
import { useEffect } from 'react'

import {
  applyVisualPreferences,
  cacheVisualPreferences,
  normalizeVisualPreferences,
  VISUAL_PREFERENCES_EVENT,
  type VisualPreferences
} from '../../utils/preferences/userPreferences'
import { USER_PREFERENCES_COMPONENT } from '../configuration/profile/schema'

/**
 * Applies the signed-in user's visual preferences (text size, density,
 * reduced motion) to the whole app. Mounted only inside the private layout:
 * on sign-out it unmounts and the defaults come back.
 */
export const UserPreferencesSync = () => {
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
  }, [configurations, loading])

  // Instant preview from the settings page (before/without a refetch).
  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<VisualPreferences>).detail
      if (detail) {
        applyVisualPreferences(detail)
        cacheVisualPreferences(detail)
      }
    }
    window.addEventListener(VISUAL_PREFERENCES_EVENT, onChange)
    return () => {
      window.removeEventListener(VISUAL_PREFERENCES_EVENT, onChange)
      applyVisualPreferences(null)
    }
  }, [])

  return null
}
