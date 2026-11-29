'use client'

import { useRbacPermissionCatalog } from 'npm-pkg-hook'
import { useMemo } from 'react'

import type { PermissionAction, PermissionView } from '../types'

/**
 * Permission catalog defined by the backend (views and the actions that
 * apply to each one). Same keys used by the menu and the GraphQL policies.
 */
export const usePermissionCatalog = (enabled = true) => {
  const { views, loading, error, refetch, catalog } = useRbacPermissionCatalog({ skip: !enabled })

  const permissionViews = useMemo<PermissionView[]>(() => views.map(view => ({
    subject: view.view,
    label: view.label,
    actions: view.actions as PermissionAction[]
  })), [views])

  const ready = enabled && !loading && !error && Boolean(catalog)

  return {
    catalog: permissionViews,
    loading: enabled && loading,
    error,
    ready,
    refetch,
    isEmpty: ready && permissionViews.length === 0
  }
}
