import {
 ACTIONS, buildPaginationItems, buildReorder, countPermissionModules, countPermissions, dateBounds, safeSubject, togglePermission, validateRoleForm 
} from '../../../helpers'
import type {
 PermissionView, Role, RolePermissions 
} from '../../../types'
import {
 allRange, applyRange, filterRows, matrixRows 
} from '../permissionMatrix/selection'

jest.mock('npm-pkg-hook', () => ({ getDateFormatter: jest.fn() }))

const catalog: PermissionView[] = [
  { subject: 'sales', label: 'Ventas', actions: ['read', 'create'] },
  { subject: 'sales', label: 'Ventas', actions: ['read', 'export'] },
  { subject: 'returns', label: 'Devolución', actions: [] }
]

it.each(['__proto__', 'constructor', 'prototype', '  ', ' CONSTRUCTOR '])('rechaza la clave %j', key => {
  expect(safeSubject(key)).toBe(false)
  const old = {}
  expect(togglePermission(old, key, 'read', true)).toBe(old)
  expect(matrixRows([{ subject: key, actions: ['read'], label: key }], old)).toEqual([])
})

it('unifica el catálogo duplicado, conserva el orden y filtra acentos', () => {
  const rows = matrixRows(catalog, { old: ['approve'] })
  expect(rows.map(row => row.subject)).toEqual(['sales', 'returns', 'old'])
  expect(rows[0].actions).toEqual(['read', 'create', 'export'])
  expect(filterRows(rows, ' devolucion ')).toEqual([rows[1]])
})

it('aplica solo las acciones del catálogo y conserva incluso claves antiguas al modificar un módulo', () => {
  const value = JSON.parse('{"sales":["read","historic"],"old":["cancel"]}') as RolePermissions
  const rows = matrixRows(catalog, value)
  const before = JSON.stringify(value)
  const next = applyRange(value, rows, allRange(rows.length, true))
  expect(next).toEqual({ sales: ['read', 'create', 'export', 'historic'], old: ['cancel'] })
  expect(JSON.stringify(value)).toBe(before)
  expect(applyRange(next, rows, allRange(rows.length, true))).toBe(next)
  expect(applyRange(next, rows, allRange(rows.length, false))).toEqual({ sales: ['historic'], old: ['cancel'] })
  expect(togglePermission(value, 'sales', 'update', true).sales).toContain('historic')
})

it('conserva los ocho campos y cuenta módulos con asignaciones', () => {
  expect(ACTIONS).toHaveLength(8)
  expect(countPermissions({ a: ['read', 'create'], b: [] })).toBe(2)
  expect(countPermissionModules({ a: ['read', 'create'], b: [] })).toBe(1)
})

it('valida el nombre reservado, el límite de descripción y el mínimo de permisos', () => {
  expect(Object.keys(validateRoleForm({ name: ' superadmin ', description: 'x'.repeat(256), permissions: {} })).sort())
    .toEqual(['description', 'name', 'permissions'])
})

it('conserva la prioridad exclusiva de SUPERADMIN al reordenar roles activos', () => {
  const roles: Role[] = ['SUPERADMIN', 'Caja', 'Gerencia'].map((name, index) => ({
    name, priority: index + 1, state: 1, idRole: String(index), idStore: 'store',
    description: null, createdAt: null, updatedAt: null, permissions: {}
  }))
  expect(buildReorder(roles, 0, 1)).toBeNull()
  expect(buildReorder(roles, 2, 1)?.priorities).toEqual([{ idRole: '2', priority: 2 }, { idRole: '1', priority: 3 }])
  expect(roles.map(role => role.name)).toEqual(['SUPERADMIN', 'Caja', 'Gerencia'])
})

it('respeta los límites del día colombiano y rechaza rangos de calendario incorrectos', () => {
  expect(dateBounds('2026-12-01', '2026-12-01')).toEqual({
    fromDate: '2026-12-01T05:00:00.000Z', toDate: '2026-12-02T04:59:59.999Z'
  })
  expect(() => dateBounds('2026-02-30', '2026-03-01')).toThrow()
  expect(() => dateBounds('2026-12-02', '2026-12-01')).toThrow()
})

it('genera las páginas existentes y descarta cantidades inválidas', () => {
  expect(buildPaginationItems(3)).toEqual([1, 2, 3])
  expect(buildPaginationItems(0)).toEqual([])
  expect(buildPaginationItems(2.5)).toEqual([])
})
