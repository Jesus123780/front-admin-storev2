import { getDateFormatter } from 'npm-pkg-hook'

import {
  type PermissionAction,
  type Role,
  type RoleFormErrors,
  type RoleFormValues,
  type RolePermissions,
  StateRole
} from '../types'

export const PAGE_SIZE = 25

export const ACTIONS = [
  'read',
  'create',
  'update',
  'delete',
  'approve',
  'cancel',
  'export',
  'read_all'
] as const

export const ACTION_LABELS: Record<
  PermissionAction,
  string
> = {
  create: 'Crear',
  read: 'Consultar',
  update: 'Editar',
  delete: 'Eliminar',
  approve: 'Aprobar',
  cancel: 'Anular',
  export: 'Exportar',
  read_all: 'Ver lo de otros empleados'
}

export const DEFAULT_FILTERS = {
  search: '',
  includeInactive: false,
  from: '',
  to: ''
}

export const normalizeSubject = (value: string): string => {
  return value.trim().toLowerCase()
}

export const safeSubject = (value: string): boolean => {
  return typeof value === 'string' && value.trim().length > 0 &&
    !['__proto__', 'constructor', 'prototype'].includes(normalizeSubject(value))
}

export const isProtectedRole = (role: Role): boolean => {
  return role.name.trim().toUpperCase() === 'SUPERADMIN'
}

export const isMutableRole = (role: Role): boolean => {
  return role.state === 1 && !isProtectedRole(role)
}

/**
 * Updates a permission without mutating previous state.
 */
export function togglePermission(
  previous: RolePermissions,
  subject: string,
  action: PermissionAction,
  checked: boolean
): RolePermissions {
  if (!safeSubject(subject)) {return previous}

  const stored = Object.prototype.hasOwnProperty.call(previous, subject) ? previous[subject] : []
  if (stored.includes(action) === checked) {return previous}
  const actions = new Set(stored)

  if (checked) {
    actions.add(action)
  } else {
    actions.delete(action)
  }

  return {
    ...previous,
    [subject]: [...ACTIONS.filter(item => actions.has(item)), ...stored.filter(item => !ACTIONS.includes(item))]
  }
}

export const countPermissions = (
  permissions: RolePermissions
): number => {
  return Object.values(permissions).reduce(
    (total, actions) => total + actions.length,
    0
  )
}

export const countPermissionModules = (
  permissions: RolePermissions
): number => {
  return Object.values(permissions)
    .filter(actions => actions.length > 0)
    .length
}

export function validateRoleForm(
  values: RoleFormValues
): RoleFormErrors {
  const errors: RoleFormErrors = {}

  const name = values.name.trim()

  if (name.length < 2 || name.length > 100) {
    errors.name = 'El nombre debe tener entre 2 y 100 caracteres.'
  } else if (name.toUpperCase() === 'SUPERADMIN') {
    errors.name = 'SUPERADMIN es un nombre reservado.'
  }

  if (values.description.trim().length > 255) {
    errors.description = 'La descripción no puede superar los 255 caracteres.'
  }

  if (countPermissions(values.permissions) === 0) {
    errors.permissions = 'Selecciona al menos un permiso.'
  }

  return errors
}

/**
 * Builds an immutable global role reorder.
 *
 * Priority 1 belongs exclusively to SUPERADMIN.
 */
export function buildReorder<T extends Role>(
  roles: T[],
  source: number,
  destination: number
) {
  if (
    !Number.isInteger(source) ||
    !Number.isInteger(destination) ||
    source === destination ||
    source < 1 ||
    destination < 1 ||
    source >= roles.length ||
    destination >= roles.length ||
    !isProtectedRole(roles[0]) ||
    roles[0].priority !== 1 ||
    roles[0].state !== 1 ||
    roles.slice(1).some(role => !isMutableRole(role)) ||
    new Set(roles.map(role => role.idRole)).size !== roles.length
  ) {
    return null
  }

  const ordered = [...roles]

  const [moved] = ordered.splice(source, 1)

  ordered.splice(destination, 0, moved)

  const result = ordered.map((role, index) => ({
    ...role,
    priority: index + 1
  }))

  return {
    roles: result,
    priorities: result.slice(1).map(({
      idRole,
      priority
    }) => ({
      idRole,
      priority
    }))
  }
}

/**
 * Converts calendar dates into UTC boundaries.
 * Business timezone: Colombia (UTC-5).
 */
export function dateBounds(
  from: string,
  to: string
) {
  const valid = (value: string): boolean => {
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) &&
      new Date(`${value}T12:00:00Z`)
        .toISOString()
        .slice(0, 10) === value
    )
  }

  if (!valid(from) || !valid(to) || from > to) {
    throw new Error('Selecciona un rango de fechas válido.')
  }

  return {
    fromDate: new Date(
      `${from}T00:00:00-05:00`
    ).toISOString(),

    toDate: new Date(
      `${to}T23:59:59.999-05:00`
    ).toISOString()
  }
}

export function formatDate(value?: string | null): string {
  return getDateFormatter().formatDate(value, { fallback: '—' })
}





export const SUPERADMIN_ROLE = 'SUPERADMIN'


export const isActiveRole = (
  role: Role
): boolean => {
  return role.state === StateRole.ACTIVE
}


export const buildPaginationItems = (
  totalPages: number
): number[] => {
  if (
    !Number.isSafeInteger(totalPages) ||
    totalPages < 1
  ) {
    return []
  }

  return Array.from(
    { length: totalPages },
    (_, index) => index + 1
  )
}
