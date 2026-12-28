'use client'

import {
 Button, CheckboxCubeToMemo, Icon, InputQuery, Options, StatusTag, Tag
} from 'pkg-components'
import {
 type MouseEvent, useContext, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore
} from 'react'

import { Context } from '@/context/Context'

import {
 ACTION_LABELS, ACTIONS, countPermissions 
} from '../../../helpers'
import type {
 PermissionMatrixProps, PermissionMatrixRow, RolePermissions 
} from '../../../types'
import styles from './PermissionMatrix.module.css'
import {
 ACTION_META, type ActionFamily, applyPreset, DEFAULT_ICON, FAMILY_LABELS, LEGACY_ICON, matchesFilter, PRESETS, ROW_FILTERS,
 type RowFilter, rowStatus, VIEW_HINTS, VIEW_ICONS
} from './presentation'
import {
 allRange, applyRange, containsCell, countRangeChanges, filterRows, matrixRows, selectedFor
} from './selection'
import { usePermissionRange } from './usePermissionRange'

type Notify = (opts: { title: string, description: string, backgroundColor: 'success' | 'warning' | 'error' }) => void

const actionLabel = (action: string) =>
  Object.prototype.hasOwnProperty.call(ACTION_LABELS, action) ? ACTION_LABELS[action as keyof typeof ACTION_LABELS] : action

/** Legend: Tag colors of pkg-components matching each family. */
const FAMILY_TAGS: ReadonlyArray<{ family: ActionFamily, color: 'secondary' | 'success' | 'warning' | 'error', background: 'secondary' | 'success' | 'warning' | 'error' }> = [
  { family: 'read', color: 'secondary', background: 'secondary' },
  { family: 'write', color: 'success', background: 'success' },
  { family: 'approve', color: 'warning', background: 'warning' },
  { family: 'danger', color: 'error', background: 'error' }
]

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const COMPACT_QUERY = '(max-width: 64rem)'
const subscribeCompact = (listener: () => void) => {
  const query = window.matchMedia?.(COMPACT_QUERY)
  query?.addEventListener('change', listener)
  return () => query?.removeEventListener('change', listener)
}
const getCompact = () => window.matchMedia?.(COMPACT_QUERY)?.matches ?? false
const getDesktop = () => false

interface ModuleToggleProps {
  id: string
  label: string
  visibleLabel?: string
  checked: boolean
  partial: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}

/** Row-level toggle. CheckboxCubeToMemo ignores `indeterminate`, so the native state is set here. */
function ModuleToggle({ id, label, visibleLabel, checked, partial, disabled, onChange }: ModuleToggleProps) {
  const wrapper = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const input = wrapper.current?.querySelector('input')
    if (input) {input.indeterminate = partial}
  })
  return (
    <span className={styles.module_toggle} data-partial={partial || undefined} ref={wrapper}>
      <CheckboxCubeToMemo checked={checked} disabled={disabled} id={id} size='sm'
        label={<><span className={styles.sr_only}>{label}</span>{visibleLabel && <span aria-hidden='true'>{visibleLabel}</span>}</>}
        onChange={event => onChange(event.target.checked)} />
    </span>
  )
}

export function PermissionMatrix({ catalog, value, disabled = false, onChange, icons }: PermissionMatrixProps) {
  const id = useId()
  const compact = useSyncExternalStore(subscribeCompact, getCompact, getDesktop)
  const { sendNotification } = useContext(Context) as unknown as { sendNotification?: Notify }
  const notify: Notify = options => sendNotification?.(options)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<RowFilter>('all')
  const [undo, setUndo] = useState<{ before: RolePermissions, after: RolePermissions, catalog: PermissionMatrixProps['catalog'] } | null>(null)
  const rows = useMemo(() => matrixRows(catalog, value), [catalog, value])
  const statuses = useMemo(() => new Map(rows.map(row => [row.subject, rowStatus(row, selectedFor(value, row.subject))])), [rows, value])
  const searched = useMemo(() => filterRows(rows, search), [rows, search])
  const visible = useMemo(() => searched.filter(row => matchesFilter(filter, statuses.get(row.subject) ?? 'none')),
    [searched, filter, statuses])
  const filterCounts = Object.fromEntries(ROW_FILTERS.map(item => [item.id,
    searched.filter(row => matchesFilter(item.id, statuses.get(row.subject) ?? 'none')).length])) as Record<RowFilter, number>
  const editable = rows.filter(row => !row.legacy && row.actions.length > 0)
  const hidden = editable.length - visible.filter(row => !row.legacy && row.actions.length > 0).length
  const totalActions = editable.reduce((sum, row) => sum + row.actions.length, 0)
  const assignedActions = editable.reduce((sum, row) =>
    sum + row.actions.filter(action => selectedFor(value, row.subject).includes(action)).length, 0)
  const coverage = totalActions ? Math.round(assignedActions / totalActions * 100) : 0
  const all = editable.length > 0 && editable.every(row =>
    row.actions.every(action => selectedFor(value, row.subject).includes(action)))

  function change(next: RolePermissions) {
    if (disabled || next === value) {return false}
    setUndo({ before: value, after: next, catalog })
    onChange(next)
    return true
  }

  /** Bulk changes are easy to miss in a long list: confirm them with a toast. */
  function changeAndNotify(next: RolePermissions, scope: string) {
    const diff = countPermissions(next) - countPermissions(value)
    if (!change(next) || diff === 0) {return}
    notify(diff > 0
      ? { title: 'Permisos asignados', description: `${plural(diff, 'permiso', 'permisos')} en ${scope}. Puedes deshacerlo antes de guardar.`, backgroundColor: 'success' }
      : { title: 'Permisos quitados', description: `${plural(-diff, 'permiso', 'permisos')} en ${scope}. Puedes deshacerlo antes de guardar.`, backgroundColor: 'warning' })
  }

  const { preview, handlers } = usePermissionRange(visible, value, disabled, range => {
    const count = countRangeChanges(value, visible, range)
    const next = applyRange(value, visible, range)
    // A single cell is an ordinary click: no toast.
    if (count > 1) {changeAndNotify(next, 'el rango seleccionado')}
    else {change(next)}
  })
  const delta = preview ? countRangeChanges(value, visible, preview) : 0
  const previewLabel = delta === 0 ? 'Sin cambios en este rango' :
    `${preview?.checked ? 'Asignar' : 'Quitar'} ${plural(delta, 'permiso', 'permisos')} al soltar`
  const canUndo = undo !== null && undo.after === value && undo.catalog === catalog && !disabled

  // Global scope: when the search hides editable modules, the label says the button reaches them too.
  const bulkLabel = `${all ? 'Quitar' : 'Seleccionar'} todo el catálogo${hidden > 0
    ? ` (${hidden} ${hidden === 1 ? 'oculto' : 'ocultos'})` : ''}`

  const emptyMessage = !rows.length ? 'No hay módulos disponibles para configurar permisos.'
    : filter !== 'all' && searched.length ? 'Ningún módulo coincide con este filtro.' : 'No se encontraron módulos.'

  const undoButton = canUndo && (
    <Button border='none' iconName='IconReload' iconSize={14} padding='var(--spacing-sm) var(--spacing-md)' type='button'
      onClick={() => {
        onChange(undo.before)
        setUndo(null)
        notify({ title: 'Cambio deshecho', description: 'Los permisos volvieron a como estaban.', backgroundColor: 'success' })
      }}>Deshacer</Button>
  )

  const bulkButton = (
    <Button disabled={disabled || !editable.length} padding='var(--spacing-sm) var(--spacing-lg)' type='button'
      onClick={() => changeAndNotify(applyRange(value, editable, allRange(editable.length, !all)),
        plural(editable.length, 'módulo', 'módulos'))}>
      {bulkLabel}
    </Button>
  )

  const presets = PRESETS.map(preset => (
    <button className={styles.preset} disabled={disabled || !editable.length} key={preset.id}
      title={compact ? undefined : preset.description} type='button'
      onClick={() => changeAndNotify(applyPreset(value, editable, preset.actions), `la plantilla «${preset.label}»`)}>
      <Icon color='currentColor' icon={preset.icon} size={14} />
      {compact ? <span><strong>{preset.label}</strong><small>{preset.description}</small></span> : preset.label}
    </button>
  ))

  function changeAction(row: number, column: number, checked: boolean) {
    const cell = { row, column }
    change(applyRange(value, visible, { start: cell, end: cell, checked }))
  }

  /** Touch and pen: the whole cell toggles, not only the 16px box. Mouse clicks go through the range gesture. */
  function cellClick(event: MouseEvent<HTMLTableCellElement>) {
    if ((event.target as Element).closest('label, input')) {return}
    event.currentTarget.querySelector<HTMLInputElement>('input:not(:disabled)')?.click()
  }

  return (
    <section aria-label='Permisos del sistema' className={styles.permission_section}>
      <div className={styles.panel_head}>
        <div className={styles.panel_title}>
          <span aria-hidden='true' className={styles.panel_icon}><Icon color='currentColor' icon='IconLock' size={18} /></span>
          <div>
            <h3>Permisos por módulo</h3>
            <p>{plural(assignedActions, 'permiso asignado', 'permisos asignados')} de {totalActions} disponibles</p>
          </div>
        </div>
        <div className={styles.coverage} title={`${coverage}% del catálogo`}>
          <span aria-label='Cobertura del catálogo' aria-valuemax={100} aria-valuemin={0} aria-valuenow={coverage}
            className={styles.coverage_track} role='progressbar'>
            <span className={styles.coverage_fill} style={{ width: `${coverage}%` }} />
          </span>
          <strong>{coverage}%</strong>
        </div>
        {!compact && <div aria-label='Colores por tipo de acción' className={styles.legend} role='list'>
          {FAMILY_TAGS.map(item => (
            <span key={item.family} role='listitem'>
              <Tag backgroundColor={item.background} color={item.color} rounded='full' size='sm' textTransform='none' variant='soft'>
                <span aria-hidden='true' className={styles.legend_dot} data-family={item.family} />
                {FAMILY_LABELS[item.family]}
              </Tag>
            </span>
          ))}
        </div>}
      </div>

      <div className={styles.matrix_tools}>
        <div className={styles.search}>
          <InputQuery aria-label='Buscar módulos' className={styles.search_query} dataForm={{ search }}
            placeholder='Buscar módulos' handleChange={event => setSearch(event.target.value)} />
        </div>
        {compact ? (
          <select aria-label='Filtrar módulos' className={styles.filter_select} value={filter}
            onChange={event => setFilter(event.target.value as RowFilter)}>
            {ROW_FILTERS.map(item => <option key={item.id} value={item.id}>{item.label} ({filterCounts[item.id]})</option>)}
          </select>
        ) : (
          <>
            <div aria-label='Filtrar módulos' className={styles.filters} role='group'>
              {ROW_FILTERS.map(item => (
                <button aria-pressed={filter === item.id} className={styles.filter_chip} key={item.id} type='button'
                  onClick={() => setFilter(item.id)}>
                  {item.label}<span className={styles.filter_count}>{filterCounts[item.id]}</span>
                </button>
              ))}
            </div>
            <div className={styles.tool_actions}>{undoButton}{bulkButton}</div>
          </>
        )}
      </div>

      {compact ? (
        <>
          <div className={styles.catalog_tools}>
            <Options active={catalogOpen} className={styles.catalog_actions} index={`${id}-catalog`}
              label='Plantillas y acciones' handleClick={() => setCatalogOpen(open => !open)}>
              <div className={styles.catalog_options}>
                <div className={styles.compact_presets}>{presets}</div>
                {bulkButton}
              </div>
            </Options>
            {undoButton}
          </div>
          {disabled && <span className={styles.read_only}><StatusTag label='Solo lectura' size='sm' tone='expired' /></span>}
          {visible.length > 0 ? (
            <ul aria-label='Módulos y acciones' className={styles.module_list} role='list'>
              {visible.map((row, index) => (
                <PermissionModule key={row.subject} id={`${id}-compact-${index}`} row={row}
                  selected={selectedFor(value, row.subject)} icon={icons?.[row.subject]} disabled={disabled}
                  onToggleAll={checked => change(applyRange(value, [row], allRange(1, checked)))}
                  onToggleAction={(column, checked) => changeAction(index, column, checked)} />
              ))}
            </ul>
          ) : <p className={styles.empty} role='status'>{emptyMessage}</p>}
        </>
      ) : (
        <>
          <div className={styles.presets_row}>
            <span className={styles.presets_label}>Plantillas</span>
            {presets}
            <div aria-atomic='true' aria-live='polite' className={styles.status} id={`${id}-help`}>
              {preview
                ? <><StatusTag label={previewLabel} size='sm' tone={preview.checked ? 'progress' : 'review'} />
                  <span className={styles.hint}>Esc cancela</span></>
                : disabled
                  ? <StatusTag label='Solo lectura' size='sm' tone='expired' />
                  : <span className={styles.hint} data-drag>
                    <Icon color='currentColor' icon='IconDrag' size={12} /> Arrastra sobre las casillas para cambiar varias a la vez
                  </span>}
            </div>
          </div>

          <div aria-describedby={`${id}-help`} aria-label='Tabla de permisos' className={styles.table_scroll}
            data-disabled={disabled || undefined} role='region' tabIndex={0}>
            <table aria-label='Módulos y acciones' className={styles.permission_table}
              data-dragging={preview ? true : undefined} {...handlers}>
              <colgroup>
                <col className={styles.module_column} />
                {ACTIONS.map(action => <col key={action} />)}
              </colgroup>
              <thead>
                <tr>
                  <th scope='col'>Módulo</th>
                  {ACTIONS.map(action => (
                    <th data-family={ACTION_META[action].family} key={action} scope='col'
                      title={`${ACTION_LABELS[action]} · ${FAMILY_LABELS[ACTION_META[action].family]}`}>
                      <span aria-hidden='true' className={styles.action_icon}>
                        <Icon color='currentColor' icon={ACTION_META[action].icon} size={14} />
                      </span>
                      {ACTION_LABELS[action]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row, r) => {
                  const selected = selectedFor(value, row.subject)
                  const assigned = row.actions.filter(action => selected.includes(action)).length
                  const status = statuses.get(row.subject) ?? 'none'
                  const complete = status === 'complete'
                  const partial = status === 'partial'
                  // Stored actions without a column can only be shown as text.
                  const unknown = selected.filter(action => !ACTIONS.includes(action))
                  const icon = row.legacy ? LEGACY_ICON : icons?.[row.subject] ?? VIEW_ICONS[row.subject] ?? DEFAULT_ICON
                  return (
                    <tr data-legacy={row.legacy || undefined} data-status={status} key={row.subject}>
                      <th scope='row' title={row.subject !== row.label ? `${row.label} (${row.subject})` : row.label}>
                        <span className={styles.module_head}>
                          {row.actions.length > 0
                            ? <ModuleToggle checked={complete} disabled={disabled}
                              id={`${id}-all-${r}`} label={`Todos los permisos de ${row.label}`} partial={partial}
                              onChange={checked => change(applyRange(value, [row], allRange(1, checked)))} />
                            : <span aria-hidden='true' className={styles.toggle_spacer} />}
                          <span aria-hidden='true' className={styles.module_icon}>
                            <Icon color='currentColor' icon={icon} size={16} />
                          </span>
                          <span className={styles.module_text}>
                            <span className={styles.module_name}>{row.label}</span>
                            {!row.legacy && VIEW_HINTS[row.subject] && <small className={styles.module_hint}>{VIEW_HINTS[row.subject]}</small>}
                            {unknown.length > 0 && (
                              <small className={styles.module_key}>Conservados: {unknown.map(actionLabel).join(', ')}</small>
                            )}
                          </span>
                          <span className={styles.module_tag}>
                            {row.legacy && <StatusTag label='Fuera del catálogo' size='sm' tone='review' />}
                            {complete && <StatusTag label='Completo' size='sm' tone='success' />}
                            {partial && <StatusTag hideIcon label={`${assigned}/${row.actions.length}`} size='sm' tone='progress'
                              title={`${assigned} de ${row.actions.length} permisos asignados`} />}
                          </span>
                        </span>
                      </th>
                      {ACTIONS.map((action, c) => {
                        const allowed = row.actions.includes(action)
                        const stored = selected.includes(action)
                        const inRange = preview !== null && containsCell(preview, r, c)
                        const highlighted = allowed && inRange
                        const checked = highlighted && preview ? preview.checked : stored
                        const label = `${ACTION_LABELS[action]} en ${row.label}`
                        const state = allowed ? (stored ? 'on' : 'off') : (stored ? 'retained' : 'na')
                        return (
                          <td data-column={c} data-family={ACTION_META[action].family} data-row={r} data-state={state} key={action}
                            data-preview={highlighted ? (checked ? 'add' : 'remove') : inRange ? 'skip' : undefined}
                            data-editable={allowed && !disabled || undefined}
                            onClick={allowed && !disabled ? cellClick : undefined}>
                            {allowed || stored ? (
                              <span className={styles.permission_cell}
                                title={allowed ? undefined : 'Permiso histórico: se conserva al guardar, pero ya no se puede editar'}>
                                <CheckboxCubeToMemo checked={checked} disabled={disabled || !allowed}
                                  id={`${id}-${r}-${c}`} label={<span className={styles.sr_only}>{label}</span>}
                                  size='sm' onChange={event => changeAction(r, c, event.target.checked)} />
                              </span>
                            ) : (
                              <span className={styles.not_applicable}><span aria-hidden='true'>—</span>
                                <span className={styles.sr_only}>No aplica</span></span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
                {!visible.length && <tr><td className={styles.empty} colSpan={ACTIONS.length + 1}>
                  <span aria-hidden='true' className={styles.empty_icon}><Icon color='currentColor' icon='IconSearch' size={20} /></span>
                  {emptyMessage}
                </td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}

interface PermissionModuleProps {
  id: string
  row: PermissionMatrixRow
  selected: readonly string[]
  icon?: NonNullable<PermissionMatrixProps['icons']>[string]
  disabled: boolean
  onToggleAll: (checked: boolean) => void
  onToggleAction: (column: number, checked: boolean) => void
}

function PermissionModule({ id, row, selected, icon, disabled, onToggleAll, onToggleAction }: PermissionModuleProps) {
  const [open, setOpen] = useState(false)
  const status = rowStatus(row, selected)
  const assigned = row.actions.filter(action => selected.includes(action)).length
  const retained = selected.filter(action => !row.actions.some(allowed => allowed === action))
  const moduleIcon = row.legacy ? LEGACY_ICON : icon ?? VIEW_ICONS[row.subject] ?? DEFAULT_ICON

  return (
    <li className={styles.module_item} data-status={status}>
      <Options active={open} index={id} label={row.label} handleClick={() => setOpen(current => !current)}
        icon={<span className={styles.module_icon}><Icon color='currentColor' icon={moduleIcon} size={16} /></span>}
        endAdornment={
          <span className={styles.module_count}>
            {row.legacy ? 'Fuera del catálogo' : (
              <>
                <span aria-hidden='true'>{assigned}/{row.actions.length}</span>
                <span className={styles.sr_only}> {assigned} de {row.actions.length} permisos asignados</span>
              </>
            )}
          </span>
        }>
        <div className={styles.module_body}>
          {row.actions.length > 0 && (
            <>
              <ModuleToggle checked={status === 'complete'} partial={status === 'partial'} disabled={disabled} id={`${id}-all`}
                label={`Todos los permisos de ${row.label}`} visibleLabel='Todos los permisos' onChange={onToggleAll} />
              <div className={styles.action_list}>
                {ACTIONS.map((action, column) => row.actions.includes(action) && (
                  <span className={styles.permission_cell} data-family={ACTION_META[action].family} key={action}>
                    <CheckboxCubeToMemo checked={selected.includes(action)} disabled={disabled} id={`${id}-${column}`}
                      label={<>{ACTION_LABELS[action]}<span className={styles.sr_only}> en {row.label}</span></>}
                      size='sm' onChange={event => onToggleAction(column, event.target.checked)} />
                  </span>
                ))}
              </div>
            </>
          )}
          {!row.legacy && VIEW_HINTS[row.subject] && <p className={styles.module_hint}>{VIEW_HINTS[row.subject]}</p>}
          {retained.length > 0 && <p className={styles.retained}>Permisos conservados: {retained.map(actionLabel).join(', ')}</p>}
          {!row.actions.length && !retained.length && <p className={styles.retained}>No hay permisos disponibles para este módulo.</p>}
        </div>
      </Options>
    </li>
  )
}
