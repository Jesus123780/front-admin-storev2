'use client'

import {
  ConfigurationScope,
  useGetConfigurations,
  useResetConfiguration,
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

interface KeyQueue {
  inFlight: boolean
  /** Latest value the user asked for while a save was running. */
  pending?: { value: SettingsValue }
}

const SAVED_FEEDBACK_MS = 1800

/**
 * Reads every key of `componentName` for the given scope and persists each
 * change with useUpsertConfiguration.
 *
 * - Optimistic: the UI shows the new value immediately.
 * - Serialized per key: while a save is in flight, newer values are queued and
 *   only the latest one is sent next (last write wins, no out-of-order
 *   responses overwriting a newer choice).
 * - Rolls back to the last value confirmed by the server on failure.
 */
export const useScopedSettings = ({
  scope,
  componentName,
  defaults,
  skip = false
}: Params) => {
  const { sendNotification } = useContext(Context)
  const { configurations, loading, refetch } = useGetConfigurations({
    scope,
    componentName,
    skip,
    // Cache key is not per user/store: always revalidate personal data.
    fetchPolicy: 'cache-and-network'
  })
  const { upsertConfiguration } = useUpsertConfiguration()
  const { resetConfiguration } = useResetConfiguration()

  const [overrides, setOverrides] = useState<SettingsValues>({})
  const [status, setStatus] = useState<Record<string, SettingsFieldStatus>>({})
  const [resetting, setResetting] = useState(false)
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const queues = useRef<Record<string, KeyQueue>>({})

  useEffect(() => () => {
    Object.values(timers.current).forEach(clearTimeout)
  }, [])

  const stored = useMemo<SettingsValues>(() => {
    const result: SettingsValues = {}
    for (const item of configurations as StoredConfiguration[]) {
      if (item.key in defaults) { result[item.key] = item.value as SettingsValue }
    }
    return result
  }, [configurations, defaults])

  const confirmed = useMemo<SettingsValues>(() => ({ ...defaults, ...stored }), [defaults, stored])

  // Once the server copy matches an optimistic value (and nothing is in
  // flight for that key), drop the override so later server changes (another
  // device, a reset) show up instead of being masked.
  useEffect(() => {
    setOverrides(prev => {
      const settled = Object.keys(prev).filter(key =>
        !queues.current[key]?.inFlight && confirmed[key] === prev[key])
      if (settled.length === 0) { return prev }
      const next = { ...prev }
      settled.forEach(key => { delete next[key] })
      return next
    })
  }, [confirmed])

  const values = useMemo<SettingsValues>(() => ({ ...confirmed, ...overrides }), [confirmed, overrides])

  // Motivo del último fallo por clave: el aviso emergente desaparece y el estado del campo solo dice «No se guardó».
  const [failures, setFailures] = useState<Record<string, string>>({})
  const dismissFailure = useCallback((key: string) => {
    setFailures(prev => {
      if (!(key in prev)) { return prev }
      const rest = { ...prev }
      delete rest[key]
      return rest
    })
  }, [])

  const setFieldStatus = useCallback((key: string, next: SettingsFieldStatus) => {
    clearTimeout(timers.current[key])
    if (next !== 'error') { dismissFailure(key) }
    setStatus(prev => ({ ...prev, [key]: next }))
    if (next === 'saved') {
      timers.current[key] = setTimeout(() => {
        setStatus(prev => ({ ...prev, [key]: 'idle' }))
      }, SAVED_FEEDBACK_MS)
    }
  }, [dismissFailure])

  const notifyError = useCallback((description: string, key?: string) => {
    // Motivo del back (response.message / error GraphQL) con la clave afectada.
    sendNotification({ title: key ? `No se guardó "${key}"` : 'No se pudo guardar', description, backgroundColor: 'error' })
  }, [sendNotification])

  const persist = useCallback(async (key: string, value: SettingsValue): Promise<void> => {
    const queue = queues.current[key] ?? (queues.current[key] = { inFlight: false })
    if (queue.inFlight) {
      queue.pending = { value }
      return
    }

    queue.inFlight = true
    setFieldStatus(key, 'saving')
    let failure: string | null = null

    try {
      const response = await upsertConfiguration({ scope, componentName, key, value })
      if (!response.success) { failure = response.message || 'Intenta de nuevo.' }
    } catch (error) {
      failure = error instanceof Error ? error.message : 'Intenta de nuevo.'
    }

    queue.inFlight = false
    const next = queue.pending
    queue.pending = undefined

    if (next && next.value !== value) {
      await persist(key, next.value)
      return
    }

    if (failure) {
      // La respuesta falló, pero el back pudo haber persistido (error posterior a la escritura):
      // se consulta la verdad del servidor para esta clave antes de marcarla como no guardada.
      let persisted = false
      try {
        const fresh = await refetch()
        const rows = (fresh?.data?.getConfigurations ?? []) as StoredConfiguration[]
        persisted = rows.some(row => row.key === key && row.value === value)
      } catch {
        persisted = false
      }
      if (persisted) {
        setFieldStatus(key, 'saved')
        return
      }
      // Back to what the server holds (the optimistic value is dropped).
      setOverrides(prev => {
        const rest = { ...prev }
        delete rest[key]
        return rest
      })
      setFieldStatus(key, 'error')
      setFailures(prev => ({ ...prev, [key]: failure as string }))
      notifyError(failure, key)
      return
    }

    // Persisted: the server copy now matches, keep the override until the
    // list refetch catches up (avoids a flicker back to the old value).
    setFieldStatus(key, 'saved')
  }, [componentName, notifyError, refetch, scope, setFieldStatus, upsertConfiguration])

  const onChange = useCallback((key: string, value: SettingsValue) => {
    if (skip) { return }
    setOverrides(prev => ({ ...prev, [key]: value }))
    void persist(key, value)
  }, [persist, skip])

  /** Keys with a value saved on the server (answered), even if it equals the default. */
  const storedKeys = useMemo(() => Object.keys(stored), [stored])

  /** Keys whose effective value differs from the default. */
  const customizedKeys = useMemo(
    () => Object.keys(defaults).filter(key => key in stored && stored[key] !== defaults[key]),
    [defaults, stored]
  )

  /**
   * Deletes the stored values of `keys` (all customized keys by default) so
   * the defaults apply again.
   */
  const resetKeys = useCallback(async (keys: string[] = customizedKeys): Promise<void> => {
    const targets = keys.filter(key => key in stored)
    if (skip || targets.length === 0) { return }
    setResetting(true)
    try {
      const results = await Promise.allSettled(
        targets.map(key => resetConfiguration({ scope, componentName, key }))
      )
      const failed = results.filter(result =>
        result.status === 'rejected' || !result.value?.success).length
      setOverrides(prev => {
        const next = { ...prev }
        targets.forEach(key => { delete next[key] })
        return next
      })
      await refetch()
      if (failed > 0) {
        notifyError(`${failed} ajuste(s) no se pudieron restablecer.`)
      } else {
        sendNotification({
          title: 'Ajustes restablecidos',
          description: 'Se aplicaron los valores predeterminados.',
          backgroundColor: 'success'
        })
      }
    } finally {
      setResetting(false)
    }
  }, [componentName, customizedKeys, notifyError, refetch, resetConfiguration, scope, sendNotification, skip, stored])

  return {
    values,
    status,
    loading: loading && configurations.length === 0,
    resetting,
    customizedKeys,
    storedKeys,
    onChange,
    resetKeys,
    failures,
    dismissFailure
  }
}
