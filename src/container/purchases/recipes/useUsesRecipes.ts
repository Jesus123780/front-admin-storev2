'use client'

import { useQuery } from '@apollo/client'

import { STORE_SETUP_STATUS } from '../../setup/queries'
import type { StoreSetupStatus } from '../../setup/steps'

/**
 * Store answer to «¿trabajas con recetas?» (set in /setup).
 * `null` while unanswered or loading: only an explicit `false` turns recipes off.
 */
export const useUsesRecipes = (): { usesRecipes: boolean | null, loading: boolean } => {
  const { data, loading } = useQuery<{ storeSetupStatus: StoreSetupStatus }>(STORE_SETUP_STATUS, { fetchPolicy: 'cache-and-network' })
  return { usesRecipes: data?.storeSetupStatus?.usesRecipes ?? null, loading }
}
