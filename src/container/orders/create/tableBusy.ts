import type { FloorTable } from 'npm-pkg-hook'

/**
 * A floor table is busy when it has an open tab, including one handled by another employee:
 * without tables.read_all the backend hides that tab (session null) and flags it `restricted`.
 * @param table Floor table (session + restricted flag).
 * @returns True when the table cannot take a new direct sale.
 */
export const isTableBusy = (table: Pick<FloorTable, 'session' | 'restricted'>): boolean =>
  (table.session !== null && table.session !== undefined) || table.restricted === true
