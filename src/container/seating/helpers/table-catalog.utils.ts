export const MIN_SEATS = 1
export const MAX_SEATS = 30
export const MAX_BATCH = 50
export const SEAT_PRESETS = [2, 4, 6, 8, 10, 12] as const

export interface CatalogTable {
  tableId: string
  tableName: string
  seats: number
  section: string
  active: boolean
}

const key = (value: string): string => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es')

/**
 * Clamps a seat count to the allowed range.
 * @param value - Raw value.
 * @returns Integer between MIN_SEATS and MAX_SEATS.
 */
export const clampSeats = (value: unknown): number => {
  const number = Math.trunc(Number(value))
  if (!Number.isFinite(number)) {return MIN_SEATS}

  return Math.max(MIN_SEATS, Math.min(MAX_SEATS, number))
}

/**
 * Raw GraphQL rows → catalog tables (defensive: older rows may miss fields).
 * @param rows - storeTables.
 * @returns Normalized tables sorted by section then natural name order.
 */
export const toCatalog = (rows: ReadonlyArray<Record<string, unknown> | null | undefined> | null | undefined): CatalogTable[] =>
  (rows ?? [])
    .filter((row): row is Record<string, unknown> => row !== null && row !== undefined && typeof row.tableId === 'string')
    .map(row => ({
      tableId: String(row.tableId),
      tableName: typeof row.tableName === 'string' && row.tableName.trim() !== '' ? row.tableName.trim() : 'Mesa sin nombre',
      seats: clampSeats(row.seats ?? MIN_SEATS),
      section: typeof row.section === 'string' ? row.section.trim() : '',
      active: Number(row.tableState ?? 1) !== 0
    }))
    .sort((a, b) => a.section.localeCompare(b.section, 'es') || a.tableName.localeCompare(b.tableName, 'es', { numeric: true }))

/**
 * Whether a name is already used by another table (case/space-insensitive, like the server).
 * @param tables - Catalog.
 * @param name - Candidate.
 * @param exceptId - Table being edited.
 * @returns True when taken.
 */
export const isNameTaken = (tables: readonly CatalogTable[], name: string, exceptId: string | null = null): boolean =>
  key(name) !== '' && tables.some(table => table.tableId !== exceptId && key(table.tableName) === key(name))

/**
 * Next free «<prefix> N» (N after the highest number in use).
 * @param tables - Catalog.
 * @param prefix - Name prefix.
 * @returns Suggested name.
 */
export const suggestNextName = (tables: readonly CatalogTable[], prefix = 'Mesa'): string => `${prefix} ${nextNumber(tables, prefix)}`

/**
 * First number after the highest «<prefix> N» in use.
 * @param tables - Catalog.
 * @param prefix - Name prefix.
 * @returns Next number (1 when none).
 */
export const nextNumber = (tables: readonly CatalogTable[], prefix = 'Mesa'): number => {
  const pattern = new RegExp(`^${prefix.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(\\d+)$`, 'i')
  const used = tables.map(table => pattern.exec(table.tableName.trim())?.[1]).filter(Boolean).map(Number)

  return (used.length > 0 ? Math.max(...used) : 0) + 1
}

/**
 * Names of a batch: «<prefix> start» … «<prefix> start+count-1».
 * @param prefix - Name prefix.
 * @param start - First number.
 * @param count - How many.
 * @returns Names.
 */
export const batchNames = (prefix: string, start: number, count: number): string[] => {
  const safeCount = Math.max(0, Math.min(MAX_BATCH, Math.trunc(count) || 0))
  const first = Math.max(1, Math.trunc(start) || 1)
  const base = prefix.trim().replace(/\s+/g, ' ') || 'Mesa'

  return Array.from({ length: safeCount }, (_, index) => `${base} ${first + index}`)
}

/**
 * Existing section names (for suggestions), most used first.
 * @param tables - Catalog.
 * @returns Sections.
 */
export const sectionsOf = (tables: readonly CatalogTable[]): string[] => {
  const counts = new Map<string, number>()
  for (const table of tables) {if (table.section !== '') {counts.set(table.section, (counts.get(table.section) ?? 0) + 1)}}

  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([section]) => section)
}

/**
 * Tables grouped by section (tables without section go last under «Sin sección»).
 * @param tables - Catalog (already sorted).
 * @returns Groups.
 */
export const groupBySection = (tables: readonly CatalogTable[]): Array<{ section: string; tables: CatalogTable[]; seats: number }> => {
  const groups = new Map<string, CatalogTable[]>()
  for (const table of tables) {
    const section = table.section === '' ? 'Sin sección' : table.section
    groups.set(section, [...(groups.get(section) ?? []), table])
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => (a === 'Sin sección' ? 1 : 0) - (b === 'Sin sección' ? 1 : 0) || a.localeCompare(b, 'es'))
    .map(([section, items]) => ({ section, tables: items, seats: items.reduce((sum, table) => sum + table.seats, 0) }))
}

export interface SeatPoint { x: number; y: number; rotation: number }
export interface TableShape { kind: 'round' | 'rect'; width: number; height: number; seats: SeatPoint[] }

/**
 * Geometry of the top-view preview in a 200×200 box. Up to 8 seats: round table,
 * seats evenly around. More: rectangular table that grows with the seats, two long
 * sides plus heads, so chairs never overlap.
 * @param count - Seats (clamped 1–30).
 * @returns Table size and seat positions (centers, rotation in degrees).
 */
export const tableShape = (count: number): TableShape => {
  const seats = clampSeats(count)
  if (seats <= 8) {
    const radius = 46
    const orbit = radius + 22

    return {
      kind: 'round',
      width: radius * 2,
      height: radius * 2,
      seats: Array.from({ length: seats }, (_, index) => {
        const angle = (index / seats) * 2 * Math.PI - Math.PI / 2

        return { x: 100 + Math.cos(angle) * orbit, y: 100 + Math.sin(angle) * orbit, rotation: (angle * 180) / Math.PI + 90 }
      })
    }
  }
  const heads = seats >= 10 ? 2 : 1
  const perSide = Math.ceil((seats - heads) / 2)
  const pitch = Math.min(22, 150 / perSide)
  const width = pitch * perSide + 8
  const height = 52
  const points: SeatPoint[] = []
  const left = 100 - width / 2
  const top = Math.max(0, seats - heads - perSide)
  for (let index = 0; index < perSide; index++) {points.push({ x: left + pitch * (index + 0.5) + 4, y: 100 - height / 2 - 14, rotation: 0 })}
  for (let index = 0; index < top; index++) {points.push({ x: left + pitch * (index + 0.5) + 4, y: 100 + height / 2 + 14, rotation: 180 })}
  points.push({ x: left - 14, y: 100, rotation: -90 })
  if (heads === 2) {points.push({ x: left + width + 14, y: 100, rotation: 90 })}

  return { kind: 'rect', width, height, seats: points }
}
