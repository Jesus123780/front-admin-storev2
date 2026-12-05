import {
  type AppConfiguration,
  ConfigurationScope,
  useGetConfigurations,
  useResetConfiguration,
  useUpsertConfiguration
} from 'npm-pkg-hook'
import {
 Button, Icon, NewSelect, QuickMenuItem, QuickMenuItemContent, Tag 
} from 'pkg-components'
import {
 useId, useRef, useState 
} from 'react'

import type { PermissionAction } from '../../context/AccessContext'
import { ruleForPath } from '../../utils/access/routePermissions'
import styles from './QuickShortcuts.module.css'

interface ModuleEntry {
  mName: string
  mPath: string
  mIcon?: string | null
  view?: string | null
  subModules?: Array<{
    smName: string
    smPath: string
    smIcon?: string | null
    smState?: number | boolean | null
    view?: string | null
  }>
}

type CanAccess = (view: string, action?: PermissionAction) => boolean

const componentName = 'QuickShortcuts'
const scope = ConfigurationScope.USER
const internalPath = /^\/?[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/?(?:\?[a-z0-9_=&%-]+)?$/i

export function getQuickShortcutOptions(
  modules: ModuleEntry[],
  can: CanAccess,
  actions: Record<string, (() => void) | undefined>,
  navigate: (path: string) => void
) {
  const options = new Map<string, { key: string, label: string, hint: string, icon: string, open: () => void }>()

  for (const module of modules) {
    const entries = module.subModules?.length
      ? module.subModules
        .filter(item => item.smState !== 0 && item.smState !== false)
        .map(item => ({
          label: item.smName, hint: module.mName, path: item.smPath, view: item.view, icon: item.smIcon ?? module.mIcon
        }))
      : [{ label: module.mName, hint: '', path: module.mPath, view: module.view, icon: module.mIcon }]

    for (const { label, hint, path, view, icon } of entries) {
      if (!label || !path || !view || !can(view, 'read')) { continue }

      const action = Object.hasOwn(actions, path) ? actions[path] : undefined
      if (!action && !internalPath.test(path)) { continue }

      const destination = action ? path : `/${path.replace(/^\//, '')}`
      if (destination.length > 80) { continue }

      const rule = action ? null : ruleForPath(destination.split('?')[0].replace(/\/$/, ''))
      if (rule && !rule.views.some(routeView => can(routeView, rule.action ?? 'read'))) { continue }

      const key = `shortcut_${btoa(destination).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
      options.set(key, {
        key,
        label,
        hint: hint !== label && hint ? hint : action ? 'Acción del comercio' : 'Sección del comercio',
        icon: icon || 'IconLink',
        open: action ?? (() => navigate(destination))
      })
    }
  }
  return Array.from(options.values())
}

export function QuickShortcuts({
  options,
  close
}: {
  options: ReturnType<typeof getQuickShortcutOptions>
  close: () => void
}) {
  const { configurations, loading, error, refetch } = useGetConfigurations({
    scope,
    componentName,
    limit: 200,
    fetchPolicy: 'network-only'
  })
  const { upsertConfiguration } = useUpsertConfiguration()
  const { resetConfiguration } = useResetConfiguration()
  const saving = useRef(false)
  const selectId = useId()
  const [selection, setSelection] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const savedKeys = new Set((configurations as AppConfiguration[])
    .filter(entry => entry.value === true)
    .map(entry => entry.key))
  const saved = options.filter(option => savedKeys.has(option.key))
  const available = options.filter(option => !savedKeys.has(option.key))
  const selected = available.find(option => option.key === selection)
  const disabled = busy || loading || Boolean(error)

  async function save(key: string, add: boolean) {
    if (saving.current || disabled || !options.some(option => option.key === key)) { return }
    saving.current = true
    setBusy(true)
    setMessage('')
    try {
      const identity = { scope, componentName, key }
      const result = add
        ? await upsertConfiguration({ ...identity, value: true })
        : await resetConfiguration(identity)
      if (!result.success) { throw new Error(result.message ?? 'No se pudo guardar el cambio.') }
      setSelection('')
      await refetch()
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'No se pudo actualizar el acceso rápido.')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return (
    <section className={styles.shortcuts} aria-labelledby={`${selectId}-title`}>
      <div className={styles.header}>
        <span aria-hidden='true'><Icon icon='IconUpTrend' size={16} color='var(--color-icons-primary)' /></span>
        <p id={`${selectId}-title`}>Accesos rápidos</p>
        <Tag label='Nuevo' size='xs' color='primary' backgroundColor='primary-light' rounded='full' />
      </div>
      {loading && <p className={styles.feedback} role='status'>Cargando accesos…</p>}
      {error && <p className={styles.feedback} role='alert'>No se pudieron cargar los accesos rápidos.</p>}
      {!loading && !error && saved.map(option => (
        <div key={option.key} className={styles.row}>
          <QuickMenuItem
            icon={option.icon}
            label={option.label}
            hint={option.hint}
            onClick={() => { close(); option.open() }}
          />
          <Button
            type='button'
            title={`Quitar ${option.label}`}
            className={styles.remove}
            border='none'
            padding='6px'
            disabled={disabled}
            onClick={() => { void save(option.key, false) }}
          >
            <span aria-hidden='true'><Icon icon='IconDelete' size={16} color='currentColor' /></span>
          </Button>
        </div>
      ))}
      {!loading && !error && available.length > 0 && (
        <div className={styles.add}>
          <NewSelect
            id={selectId}
            title='Agregar acceso rápido'
            placeholder='Buscar un acceso'
            options={available}
            value={selected?.key ?? ''}
            getOptionValue={option => option.key}
            getOptionLabel={option => option.label}
            onValueChange={(_, option) => setSelection(option?.key ?? '')}
            autoSelectDefault={false}
            disabled={disabled}
            renderOption={option => (
              <span className={styles.option}>
                <QuickMenuItemContent icon={option.icon} label={option.label} hint={option.hint} />
              </span>
            )}
          />
          <Button
            type='button'
            className={styles.confirm}
            primary
            padding='6px 12px'
            disabled={disabled || !selected}
            onClick={() => { if (selected) { void save(selected.key, true) } }}
          >
            Agregar
          </Button>
        </div>
      )}
      {message && <p className={styles.feedback} role='alert'>{message}</p>}
    </section>
  )
}
