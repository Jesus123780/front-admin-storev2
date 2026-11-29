'use client'

/**
 * Typed bridge for the role hooks exported by npm-pkg-hook.
 *
 * The package is resolved through its compiled JavaScript
 * bundle (no .d.ts), so TypeScript infers loose/incorrect
 * signatures. These aliases describe the real contract
 * implemented in pkg-hook/src/hooks/useRoles.
 */

import {
  useCreateRole as useCreateRoleBase,
  useGetRole as useGetRoleBase,
  useGetRoles as useGetRolesBase,
  useRemoveRoles as useRemoveRolesBase,
  useUpdateRole as useUpdateRoleBase,
  useUpdateRolesPriority as useUpdateRolesPriorityBase
} from 'npm-pkg-hook'

import type {
  CreateRoleInput,
  GetRolesVars,
  Pagination,
  Role,
  RoleMutationResponse,
  RolePriority,
  RolesResponse,
  SendNotification,
  UpdateRoleInput
} from '../types'

interface RoleHookOptions {
  sendNotification?: SendNotification
  notifySuccess?: boolean
}

interface MutationState {
  loading: boolean
  error?: Error
}

export interface UseGetRolesParams extends GetRolesVars {
  skip?: boolean
  sendNotification?: SendNotification
}

export interface UseGetRolesState {
  loading: boolean
  buttonLoading: boolean
  refreshing: boolean
  error?: Error
  refetch: (variables?: Partial<GetRolesVars>) => Promise<unknown>
  roles: Role[]
  pagination: Pagination | null
  totalRecords: number
  totalPages: number
  currentPage: number
}

type UseGetRoles = (
  params?: UseGetRolesParams
) => readonly [RolesResponse | undefined, UseGetRolesState]

type UseGetRole = (params: {
  idRole?: string
  name?: string
  skip?: boolean
  sendNotification?: SendNotification
}) => readonly [
  Role | null,
  {
    loading: boolean
    error?: Error
    refetch: () => Promise<{
      data?: { getRole?: Role | null }
      error?: Error
    }>
    invalidArguments: boolean
    refreshing: boolean
  }
]

type UseCreateRole = (
  options?: RoleHookOptions
) => readonly [
  (options: { variables: { input: CreateRoleInput } }) => Promise<unknown>,
  MutationState
]

type UseUpdateRole = (
  options?: RoleHookOptions
) => readonly [
  (options: {
    variables: {
      idRole: string
      input: UpdateRoleInput
    }
  }) => Promise<unknown>,
  MutationState
]

type UseRemoveRoles = (
  options?: RoleHookOptions
) => readonly [
  (vars: { roleIds: string[] }) => Promise<RoleMutationResponse>,
  MutationState
]

type UseUpdateRolesPriority = (
  options?: RoleHookOptions
) => readonly [
  (roles: RolePriority[]) => Promise<unknown>,
  MutationState
]

export const useGetRoles = useGetRolesBase as unknown as UseGetRoles

export const useGetRole = useGetRoleBase as unknown as UseGetRole

export const useCreateRole = useCreateRoleBase as unknown as UseCreateRole

export const useUpdateRole = useUpdateRoleBase as unknown as UseUpdateRole

export const useRemoveRoles = useRemoveRolesBase as unknown as UseRemoveRoles

export const useUpdateRolesPriority =
  useUpdateRolesPriorityBase as unknown as UseUpdateRolesPriority
