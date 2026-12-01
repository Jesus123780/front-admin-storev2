import type { ApolloCache } from '@apollo/client'

/**
 * Root fields whose result depends on the visibility scope (OWN/ALL): floor, tabs, history,
 * waitlist, commitments locator / per-unit commitments and assignment candidates.
 */
export const SCOPED_FIELDS = [
  'tableFloor',
  'tableSession',
  'tableSessionHistory',
  'tableSessionAssignees',
  'pendingSales',
  'inventoryCommitmentLocator',
  'inventoryCommitments'
] as const

/** Operation names of the same data (refetched when mounted). */
export const SCOPED_QUERIES = [
  'tableFloor',
  'tableSession',
  'tableSessionHistory',
  'tableSessionAssignees',
  'pendingSales',
  'inventoryCommitmentLocator',
  'inventoryCommitments',
  'productInventoryDetail'
]

/**
 * Drops scope-filtered results from the cache (role changed: what was visible may no longer be).
 * @param cache - Apollo cache of the app.
 * @returns Fields actually evicted.
 */
export const evictScopedData = (cache: Pick<ApolloCache<unknown>, 'evict' | 'gc'>): string[] => {
  const evicted = SCOPED_FIELDS.filter(fieldName => cache.evict({ id: 'ROOT_QUERY', fieldName }))
  cache.gc()
  return evicted
}
