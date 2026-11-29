'use client'

import {
  ConfigurationScope,
  useGetConfigurations,
  useUpsertConfiguration
} from 'npm-pkg-hook'
import type {
  SettingsFieldStatus,
  SettingsValue,
  SettingsValues
} from 'pkg-components'
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { Context } from '../../../context/Context'

interface StoredConfiguration {
  key: string
  value: unknown
}

interface Params {
  /**
   * STORE: business-wide settings (owner only, enforced by the backend).
   * USER: personal preferences, owner = authenticated user, never shared.
   */
  scope: ConfigurationScope
  componentName: string
  defaults: SettingsValues
  skip?: boolean
}

const SAVED_FEEDBACK_MS = 1800

/**
 * Reads every key of `componentName` for the given scope and persists each
 * change with useUpsertConfiguration (optimistic, rolled back on failure).
 */
export const useScopedSettings = ({
  scope,
  componentName,
  defaults,
  skip = false
}: Params) => {
  const { sendNotification } = useContext(Context)
  const { configurations, loading, refetch } = useGetConfigurations({ scope, componentName })
  const { upsertConfiguration } = useUpsertConfiguration()

  const [overrides, setOverrides] = useState<SettingsValues>({})
  const [status, setStatus] = useState<Record<string, SettingsFieldStatus>>({})
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  // The list query is cache-first and not keyed by user: always revalidate so
  // a previous session's cached values are never shown to another employee.
  useEffect(() => {
    if (!skip) { void refetch() }
  }, [refetch, skip, scope, componentName])

  useEffect(() => () => {
    Object.values(timers.current).forEach(clearTimeout)
  }, [])

  const values = useMemo<SettingsValues>(() => {
    const stored: SettingsValues = {}
    for (const item of configurations as StoredConfiguration[]) {
      if (item.key in defaults) { stored[item.key] = item.value as SettingsValue }
    }
    return { ...defaults, ...stored, ...overrides }
  }, [configurations, defaults, overrides])

  const setFieldStatus = useCallback((key: string, next: SettingsFieldStatus) => {
    clearTimeout(timers.current[key])
    setStatus(prev => ({ ...prev, [key]: next }))
    if (next === 'saved') {
      timers.current[key] = setTimeout(() => {
        setStatus(prev => ({ ...prev, [key]: 'idle' }))
      }, SAVED_FEEDBACK_MS)
    }
  }, [])

  const onChange = useCallback(async (key: string, value: SettingsValue) => {
    if (skip) { return }
    const previous = values[key]
    setOverrides(prev => ({ ...prev, [key]: value }))
    setFieldStatus(key, 'saving')

    const rollback = (description: string) => {
      setOverrides(prev => ({ ...prev, [key]: previous }))
      setFieldStatus(key, 'error')
      sendNotification({ title: 'No se pudo guardar', description, backgroundColor: 'error' })
    }

    try {
      const response = await upsertConfiguration({ scope, componentName, key, value })
      if (!response.success) {
        rollback(response.message || 'Intenta de nuevo.')
        return
      }
      setFieldStatus(key, 'saved')
    } catch (error) {
      rollback(error instanceof Error ? error.message : 'Intenta de nuevo.')
    }
  }, [componentName, scope, sendNotification, setFieldStatus, skip, upsertConfiguration, values])

  return {
    values,
    status,
    loading: loading && configurations.length === 0,
    onChange: (key: string, value: SettingsValue) => { void onChange(key, value) }
  }
}
