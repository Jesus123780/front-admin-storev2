'use client'

import {
 evaluateOperation, useMyAccess, useRbacPermissionCatalog 
} from 'npm-pkg-hook'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo
} from 'react'

import { publishLinkAccess } from '../utils/routes/noticeLinks'

export type PermissionAction = 'read' | 'create' | 'update' | 'delete' | 'approve' | 'cancel' | 'export' | 'read_all'

interface AccessValue {
  storeId: string | null
  loading: boolean
  ready: boolean
  isOwner: boolean
  roleName: string | null
  can: (view: string, action?: PermissionAction) => boolean
  canAny: (views: string[], action?: PermissionAction) => boolean
  /**
   * Whether the role may run a GraphQL root operation (same table the backend
   * enforces). Use it to hide the button that triggers a mutation.
   * Unknown operations (other services) are allowed.
   */
  canOperation: (name: string, type?: 'QUERY' | 'MUTATION') => boolean
  refetch: () => Promise<unknown>
}

const DENY: AccessValue = {
  storeId: null,
  loading: true,
  ready: false,
  isOwner: false,
  roleName: null,
  can: () => false,
  canAny: () => false,
  canOperation: () => false,
  refetch: async () => undefined
}

const AccessContext = createContext<AccessValue>(DENY)

/**
 * Effective permissions of the user in the active store (deny by default).
 * Source of truth is the backend (`myAccess`); this only drives the UI.
 */
export const AccessProvider = ({
  children,
  storeId
}: {
  children: ReactNode
  storeId?: string | null
}) => {
  const { access, loading, can, refetch } = useMyAccess({ skip: !storeId })
  const { operations } = useRbacPermissionCatalog({ skip: !storeId || !access })

  const value = useMemo<AccessValue>(() => ({
    storeId: storeId && access?.idStore === storeId ? storeId : null,
    loading: Boolean(storeId) && loading && !access,
    ready: Boolean(access),
    isOwner: Boolean(access?.isOwner),
    roleName: access?.role?.name ?? null,
    can: (view, action = 'read') => can(view, action),
    canAny: (views, action = 'read') => views.some(view => can(view, action)),
    canOperation: (name, type = 'MUTATION') => {
      if (!access) {return false}
      return evaluateOperation(operations.get(`${type}:${name}`), access) !== 'deny'
    },
    refetch
  }), [access, can, loading, operations, refetch, storeId])

  const { ready, canAny } = value
  useEffect(() => {
    publishLinkAccess(ready ? canAny : null)
    return () => { publishLinkAccess(null) }
  }, [ready, canAny])

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
}

export const useAccess = (): AccessValue => useContext(AccessContext)

/**
 * Renders children only when allowed. Either by permission
 * (`view` + `action`) or by GraphQL operation (`operation`, preferred for
 * buttons: it mirrors exactly what the backend will accept).
 */
export const Can = ({
  view,
  action = 'read',
  operation,
  children,
  fallback = null
}: {
  view?: string | string[]
  action?: PermissionAction
  operation?: string | string[]
  children: ReactNode
  fallback?: ReactNode
}) => {
  const { can, canAny, canOperation } = useAccess()
  const byOperation = operation === undefined
    ? true
    : (Array.isArray(operation) ? operation : [operation]).some(name => canOperation(name))
  const byView = view === undefined
    ? true
    : Array.isArray(view) ? canAny(view, action) : can(view, action)
  return <>{byOperation && byView ? children : fallback}</>
}
