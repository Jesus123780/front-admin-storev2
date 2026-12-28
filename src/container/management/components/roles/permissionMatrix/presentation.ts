import { ruleForPath } from '@/utils/access/routePermissions'

import { ACTIONS } from '../../../helpers'
import type {
 PermissionAction, PermissionMatrixRow, RolePermissions 
} from '../../../types'

/** Action families share a color: reading, writing, approving, destructive. */
export type ActionFamily = 'read' | 'write' | 'approve' | 'danger'

export const ACTION_META: Record<PermissionAction, { icon: string, family: ActionFamily }> = {
  read: { icon: 'IconShowEye', family: 'read' },
  create: { icon: 'IconPlus', family: 'write' },
  update: { icon: 'IconEdit', family: 'write' },
  delete: { icon: 'IconDelete', family: 'danger' },
  approve: { icon: 'IconSuccess', family: 'approve' },
  cancel: { icon: 'IconCancel', family: 'danger' },
  export: { icon: 'IconDownload', family: 'read' },
  read_all: { icon: 'IconUser', family: 'read' }
}

export const FAMILY_LABELS: Record<ActionFamily, string> = {
  read: 'Lectura',
  write: 'Creación y edición',
  approve: 'Aprobación',
  danger: 'Eliminar o anular'
}

/** Same icons the side menu seeds for each module; used until (or when) the menu modules are not loaded. */
/** Module names that look alike: what each one really opens. */
export const VIEW_HINTS: Readonly<Record<string, string>> = {
  cash: '«Crear» permite abrir, agregar dinero, contar y cerrar el turno propio. «Editar» permite además sacar dinero: retiros, gastos, propinas y pagos a proveedores. No muestra otros turnos, costos ni contabilidad.',
  finance: 'Todas las cajas, libro contable, impuestos y utilidad.'
}

export const VIEW_ICONS: Readonly<Record<string, string>> = {
  dashboard: 'home',
  orders: 'IconTicket',
  tables: 'IconChair',
  refunds: 'IconRefund',
  finance: 'IconCashRegister',
  cash: 'IconWallet',
  products: 'IconBox',
  categories: 'IconCategorie',
  inventory: 'IconInventory',
  clients: 'IconUser',
  reports: 'IconChart',
  settings: 'IconConfig',
  schedules: 'IconHorario',
  whatsapp: 'IconWhatsApp',
  roles: 'IconShield',
  employees: 'IconPlusUser'
}

export const LEGACY_ICON = 'IconHistory'
export const DEFAULT_ICON = 'IconFolder'

interface MenuModule {
  mPath?: string | null
  mIcon?: string | null
  subModules?: Array<{ smPath?: string | null, smIcon?: string | null }> | null
}

/**
 * View key → icon of the menu entry that opens it. A module keeps its own icon;
 * submodules fill the views only they open (refunds, categories…). Only views with a single owner
 * route are mapped, so a module like /management does not paint roles and
 * employees with the same icon.
 */
export function buildViewIcons(modules: readonly MenuModule[]): Record<string, string> {
  const icons: Record<string, string> = {}
  const assign = (path: string | null | undefined, icon: string | null | undefined) => {
    if (!path || !icon) {return}
    const views = ruleForPath(`/${path.replace(/^\/+/, '').split('?')[0]}`)?.views ?? []
    if (views.length !== 1) {return}
    icons[views[0]] ??= icon
  }
  for (const entry of modules) {assign(entry.mPath, entry.mIcon)}
  for (const entry of modules) {
    for (const sub of entry.subModules ?? []) {assign(sub.smPath, sub.smIcon)}
  }
  return icons
}

/* ---------- Quick templates ---------- */

export interface PermissionPreset {
  id: string
  label: string
  icon: string
  description: string
  actions: readonly PermissionAction[]
}

export const PRESETS: readonly PermissionPreset[] = [
  { id: 'read', label: 'Solo consulta', icon: 'IconShowEye', description: 'Ver cada módulo, sin crear ni modificar.', actions: ['read'] },
  { id: 'operate', label: 'Operación diaria', icon: 'IconEdit', description: 'Consultar, crear y editar. Sin eliminar, anular ni aprobar.', actions: ['read', 'create', 'update', 'export'] },
  { id: 'supervise', label: 'Supervisor', icon: 'IconShield', description: 'Todo excepto eliminar.', actions: ['read', 'create', 'update', 'approve', 'cancel', 'export', 'read_all'] }
]

/**
 * Replaces the editable actions of every row with the preset (limited to what each
 * module allows). Historical actions outside the catalog are kept, as with any edit.
 */
export function applyPreset(value: RolePermissions, rows: readonly PermissionMatrixRow[], actions: readonly PermissionAction[]): RolePermissions {
  let next = value
  for (const row of rows) {
    if (row.legacy || row.actions.length === 0) {continue}
    const before = Object.prototype.hasOwnProperty.call(value, row.subject) ? value[row.subject] : []
    const kept = before.filter(action => !row.actions.includes(action))
    const wanted = row.actions.filter(action => actions.includes(action))
    const after = [...ACTIONS.filter(action => wanted.includes(action) || kept.includes(action)), ...kept.filter(action => !ACTIONS.includes(action))]
    if (after.length === before.length && after.every((action, index) => action === before[index])) {continue}
    if (next === value) {next = { ...value }}
    next[row.subject] = after
  }
  return next
}

/* ---------- Row filters ---------- */

export type RowFilter = 'all' | 'assigned' | 'partial' | 'none'

export const ROW_FILTERS: ReadonlyArray<{ id: RowFilter, label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'assigned', label: 'Con acceso' },
  { id: 'partial', label: 'Parciales' },
  { id: 'none', label: 'Sin acceso' }
]

export function rowStatus(row: PermissionMatrixRow, selected: readonly string[]): 'legacy' | 'complete' | 'partial' | 'none' {
  if (row.legacy) {return 'legacy'}
  const assigned = row.actions.filter(action => selected.includes(action)).length
  if (assigned === 0) {return 'none'}
  return assigned === row.actions.length ? 'complete' : 'partial'
}

export function matchesFilter(filter: RowFilter, status: ReturnType<typeof rowStatus>): boolean {
  if (filter === 'all') {return true}
  if (filter === 'assigned') {return status === 'complete' || status === 'partial' || status === 'legacy'}
  return status === filter
}
