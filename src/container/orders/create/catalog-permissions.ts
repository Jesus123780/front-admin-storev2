import type { PermissionAction } from '../../../context/AccessContext'

interface AccessCan {
  can: (view: string, action?: PermissionAction) => boolean
}

/**
 * Insignia ver/editar producto en el catálogo del POS: exige exactamente lo que exige
 * la ruta /products/edit (routePermissions: views ['products'], action 'update').
 * No usa canOperation: con el catálogo RBAC sin cargar o fallido, una operación
 * desconocida se permite y mostraría un enlace que la ruta luego rechaza.
 */
export const canEditProductFromPos = (access: AccessCan): boolean =>
  access.can('products', 'update')
