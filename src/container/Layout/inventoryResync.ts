/**
 * Resync of the inventory screens with the realtime stock stream.
 *
 * `useInventoryAvailability` patches stock fields in the Apollo cache while connected and, on
 * every (re)connection, refetches only the POS catalog. Changes that happened before the stream
 * was live (first connection after the list loaded) or while it was down (reconnection) would be
 * lost for the inventory list and its store totals: they are refetched when the stream turns live.
 */

export type AvailabilityStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'denied'

/** Operation names of the inventory list (src/container/product/list) refreshed on resync. */
export const INVENTORY_RESYNC_QUERIES = ['productsInventory', 'productsInventoryTotals'] as const

/** The stream just became live after connecting or reconnecting (not on every render while live). */
export const shouldResyncInventory = (previous: AvailabilityStatus, next: AvailabilityStatus): boolean =>
  next === 'live' && (previous === 'connecting' || previous === 'reconnecting')

/**
 * Inventory queries currently mounted: only those are refetched (refetching a name that is not
 * active makes Apollo warn "Unknown query" and does nothing).
 * @param activeNames Operation names of the active observable queries.
 * @returns The inventory queries to refetch.
 */
export const inventoryQueriesToResync = (activeNames: Iterable<string | undefined>): string[] => {
  const active = new Set(activeNames)

  return INVENTORY_RESYNC_QUERIES.filter(name => active.has(name))
}
