/* =====================================================
 * ROLE DOMAIN
 * ===================================================== */

export enum StateRole {
  ACTIVE = 1,
  INACTIVE = 0
}

export type PermissionAction =
  | 'read'
  | 'create'
  | 'update'
  | 'delete'
  | 'approve'
  | 'cancel'
  | 'export'
  | 'read_all'

export type RolePermissions = Record<
  string,
  PermissionAction[]
>

/**
 * Represents a role returned by the backend.
 */
export interface Role {
  idRole: string
  idStore: string
  name: string
  priority: number | null
  description: string | null
  state: StateRole
  permissions: RolePermissions
  createdAt: string | null
  updatedAt: string | null
}

/**
 * Represents a role priority update.
 */
export interface RolePriority {
  idRole: string
  priority: number
}

/**
 * Input required to create a role.
 */
export interface CreateRoleInput {
  name: string
  priority?: number | null
  description?: string | null
  permissions: RolePermissions
}

/**
 * Input required to update an existing role.
 *
 * Permissions are replaced entirely when provided.
 */
export interface UpdateRoleInput {
  name?: string
  description?: string | null
  permissions?: RolePermissions
}

/* =====================================================
 * GRAPHQL COMMON RESPONSES
 * ===================================================== */

export interface Pagination {
  totalRecords: number
  totalPages: number
  currentPage: number
}

export interface GraphQLErrorContext {
  limit?: number | null
  value?: string | number | null
  label?: string | null
  key?: string | null
}

export interface GraphQLErrorItem {
  path?: string | null
  message?: string | null
  type?: string | null
  context?: GraphQLErrorContext | null
}

/**
 * Generic backend response.
 */
export interface RoleResponse<T> {
  success: boolean | null
  message: string | null
  errors?: Array<GraphQLErrorItem | null> | null
  data: T | null
}

/**
 * Paginated response.
 */
export interface PaginatedResponse<T>
  extends RoleResponse<T[]> {
  pagination: Pagination | null
}

/* =====================================================
 * ROLE GRAPHQL RESPONSES
 * ===================================================== */

export type RolesResponse = PaginatedResponse<Role>

export interface RoleMutationResponse
  extends RoleResponse<Role> {
  affectedCount?: number | null
}

export interface GetRolesResponse {
  getRoles: RolesResponse | null
}

export interface GetRoleResponse {
  getRole: Role
}

export interface CreateRoleResponse {
  createRoleMutation: RoleMutationResponse
}

export interface UpdateRoleResponse {
  updateRoleMutation: RoleMutationResponse
}

/**
 * Response for mutations affecting multiple roles.
 *
 * Bulk mutations return an affected count
 * instead of an individual role.
 */
export interface BulkRoleMutationResponse {
  success: boolean | null
  message: string | null
  affectedCount?: number | null
  errors?: Array<GraphQLErrorItem | null> | null
  data?: Role | null
}

export interface UpdateRolesPriorityResponse {
  updateRolesPriority: BulkRoleMutationResponse
}

export interface RemoveRolesResponse {
  removeRoles: BulkRoleMutationResponse
}

/* =====================================================
 * GRAPHQL VARIABLES
 * ===================================================== */

export interface GetRolesVars {
  idStore?: string
  search?: string
  max?: number
  page?: number
  fromDate?: string
  toDate?: string
  includeInactive?: boolean
}

export interface GetRoleVars {
  idRole?: string
  name?: string
}

export interface CreateRoleVars {
  input: CreateRoleInput
}

export interface UpdateRoleVars {
  idRole: string
  input: UpdateRoleInput
}

export interface UpdateRolesPriorityVars {
  roles: RolePriority[]
}

export interface RemoveRolesVars {
  roleIds: string[]
}

/* =====================================================
 * FILTERS
 * ===================================================== */

/**
 * Filters currently applied to the backend query.
 */
export interface ManagementFilters {
  search: string
  includeInactive: boolean
  fromDate?: string
  toDate?: string
}

/**
 * Editable filter values before submitting the query.
 */
export interface FilterDraft {
  search: string
  includeInactive: boolean
  from: string
  to: string
}

/* =====================================================
 * ROLE FORM
 * ===================================================== */

export interface RoleFormValues {
  name: string
  description: string
  permissions: RolePermissions
}

export interface RoleFormErrors {
  name?: string
  description?: string
  permissions?: string
}

export type RoleFormMode = 'create' | 'edit'

/**
 * Discriminated union representing the current modal.
 */
export type RoleModal =
  | {
      mode: 'create'
    }
  | {
      mode: 'edit'
      role: Role
    }

/**
 * Props for the role creation and edition form.
 */
export interface FormRolesProps {
  role?: Role | null
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: RoleFormValues) => Promise<void>
}

/* =====================================================
 * PERMISSION CATALOG
 * ===================================================== */

/**
 * Normalized permission catalog entry.
 */
export interface PermissionView {
  subject: string
  label: string
  /** Actions that apply to this view (backend permission catalog). */
  actions: PermissionAction[]
}

/**
 * Individual permission.
 */
export interface PermissionItem {
  subject: string
  action: PermissionAction
}

/**
 * Permission matrix row.
 *
 * Legacy permissions are those that no longer exist
 * in the current backend module catalog.
 */
export interface PermissionMatrixRow extends PermissionView {
  legacy: boolean
}

/**
 * Props for PermissionMatrix.
 */
export interface PermissionMatrixProps {
  catalog: PermissionView[]
  value: RolePermissions
  disabled?: boolean
  onChange: (value: RolePermissions) => void
  /** Icon per view key (from the side menu modules). Falls back to a static map. */
  icons?: Readonly<Record<string, string>>
}

/* =====================================================
 * DRAG AND DROP
 * ===================================================== */

export interface DragLocation {
  index: number
  droppableId?: string
}

export interface DragResult {
  draggableId: string
  source: DragLocation
  destination?: DragLocation | null
}

/**
 * Result of a validated role reorder operation.
 */
export interface RoleReorderResult {
  roles: Role[]
  priorities: RolePriority[]
}

/* =====================================================
 * ROLE LIST
 * ===================================================== */

export interface ListRolesProps {
  roles: Role[]
  loading?: boolean
  disabled?: boolean
  canReorder?: boolean
  onEdit: (role: Role) => void
  onRemove: (roleIds: string[]) => void
  onReorder: (result: DragResult) => void
}

/* =====================================================
 * NOTIFICATIONS
 * ===================================================== */

export type NotificationColor =
  | 'error'
  | 'success'
  | 'warning'
  | 'info'

export interface NotificationPayload {
  title: string
  description: string
  backgroundColor: NotificationColor
}

export type SendNotification = (
  payload: NotificationPayload
) => void
