import { ACTIONS, safeSubject } from '../../../helpers'
import type {
 PermissionAction, PermissionMatrixRow, PermissionView, RolePermissions 
} from '../../../types'

export interface Cell { row: number, column: number }
export interface Range { start: Cell, end: Cell, checked: boolean }

export const selectedFor = (value: RolePermissions, subject: string): PermissionAction[] =>
  Object.prototype.hasOwnProperty.call(value, subject) ? value[subject] : []

export function matrixRows(catalog: PermissionView[], value: RolePermissions): PermissionMatrixRow[] {
  const rows = new Map<string, PermissionMatrixRow>()
  for (const view of catalog) {
    if (!safeSubject(view.subject)) {continue}
    const current = rows.get(view.subject)
    const actions = ACTIONS.filter(action => view.actions.includes(action) || current?.actions.includes(action))
    rows.set(view.subject, { ...view, actions, legacy: false })
  }
  for (const subject of Object.keys(value)) {
    if (safeSubject(subject) && !rows.has(subject)) {
      rows.set(subject, { subject, label: subject, actions: [], legacy: true })
    }
  }
  return [...rows.values()]
}

const searchable = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function filterRows(rows: PermissionMatrixRow[], search: string) {
  const term = searchable(search)
  return term ? rows.filter(row => searchable(row.label).includes(term) || searchable(row.subject).includes(term)) : rows
}

export function containsCell(range: Range, row: number, column: number) {
  return row >= Math.min(range.start.row, range.end.row) && row <= Math.max(range.start.row, range.end.row) &&
    column >= Math.min(range.start.column, range.end.column) && column <= Math.max(range.start.column, range.end.column)
}

/** Visit only editable cells whose value would actually change. */
function visitChanges(value: RolePermissions, rows: PermissionMatrixRow[], range: Range,
  visit: (subject: string, before: PermissionAction[], changes: PermissionAction[]) => void) {
  const firstRow = Math.max(0, Math.min(range.start.row, range.end.row))
  const lastRow = Math.min(rows.length - 1, Math.max(range.start.row, range.end.row))
  const firstColumn = Math.max(0, Math.min(range.start.column, range.end.column))
  const lastColumn = Math.min(ACTIONS.length - 1, Math.max(range.start.column, range.end.column))
  const columns = ACTIONS.slice(firstColumn, lastColumn + 1)

  for (let index = firstRow; index <= lastRow; index++) {
    const row = rows[index]
    if (row.legacy || !safeSubject(row.subject)) {continue}
    const before = selectedFor(value, row.subject)
    const changes = columns.filter(action => row.actions.includes(action) && before.includes(action) !== range.checked)
    if (changes.length) {visit(row.subject, before, changes)}
  }
}

export function countRangeChanges(value: RolePermissions, rows: PermissionMatrixRow[], range: Range) {
  let count = 0
  visitChanges(value, rows, range, (_subject, _before, changes) => { count += changes.length })
  return count
}

/** Stored actions outside the editable selection survive a full replacement by GraphQL. */
export function applyRange(value: RolePermissions, rows: PermissionMatrixRow[], range: Range): RolePermissions {
  let next = value
  visitChanges(value, rows, range, (subject, before, changes) => {
    if (next === value) {next = { ...value }}
    const set = new Set(before)
    for (const action of changes) {
      if (range.checked) {set.add(action)}
      else {set.delete(action)}
    }
    next[subject] = [...ACTIONS.filter(action => set.has(action)), ...[...set].filter(action => !ACTIONS.includes(action))]
  })
  return next
}

export function allRange(rowCount: number, checked: boolean): Range {
  return { start: { row: 0, column: 0 }, end: { row: rowCount - 1, column: ACTIONS.length - 1 }, checked }
}
