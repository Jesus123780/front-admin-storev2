import {
 type Bounds, type Box, collides, rotateGroup, slide, type Vec 
} from './collision'
import {
 buildFloorPlan, type FloorInput, tableGeometry 
} from './layout'

/** Saved shape (same as the server's FloorLayout). */
export interface SavedChair { x: number; z: number; rotation: number }
export interface SavedLayout { x: number; z: number; rotation: number; chairs: SavedChair[] | null }

export interface OrderLine { itemId: string; productName: string; quantity: number }

export interface ArrangeInput extends FloorInput {
  layout?: SavedLayout | null
  items?: OrderLine[]
}

/** A table on the plan: world position/rotation; chairs relative to the table. */
export interface ArrangedTable {
  tableId: string
  tableName: string
  section: string
  status: FloorInput['status']
  seats: number
  kind: 'square' | 'rect'
  width: number
  depth: number
  x: number
  z: number
  rotation: number
  chairs: SavedChair[]
  /** Chairs still in their default places: the back row of a long table is drawn as a bench. */
  defaultChairs: boolean
  /** No saved arrangement: placed by the automatic plan (saved as null). */
  automatic: boolean
  items: OrderLine[]
}

export interface Arrangement {
  tables: ArrangedTable[]
  bounds: Bounds
  /** Where the automatic plan puts each table (for «Automática»). */
  auto: Record<string, Vec>
}

const CHAIR_HALF = { hw: 0.26, hd: 0.25 }
/** A chair stays close enough to be part of its table. */
export const CHAIR_REACH = 1.8

/**
 * Local → world (rotation about the vertical axis, same convention as three.js).
 * @param table - Table.
 * @param local - Local point.
 * @returns World point.
 */
export const toWorld = (table: Pick<ArrangedTable, 'x' | 'z' | 'rotation'>, local: Vec): Vec => {
  const cos = Math.cos(table.rotation)
  const sin = Math.sin(table.rotation)

  return { x: table.x + local.x * cos + local.z * sin, z: table.z - local.x * sin + local.z * cos }
}

/**
 * World → local (inverse of toWorld).
 * @param table - Table.
 * @param world - World point.
 * @returns Local point.
 */
export const toLocal = (table: Pick<ArrangedTable, 'x' | 'z' | 'rotation'>, world: Vec): Vec => {
  const dx = world.x - table.x
  const dz = world.z - table.z
  const cos = Math.cos(table.rotation)
  const sin = Math.sin(table.rotation)

  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos }
}

export const tableBox = (table: ArrangedTable): Box => ({ x: table.x, z: table.z, hw: table.width / 2, hd: table.depth / 2, angle: table.rotation })

export const chairBox = (table: ArrangedTable, index: number): Box => {
  const chair = table.chairs[index]
  const world = toWorld(table, chair)

  return { x: world.x, z: world.z, ...CHAIR_HALF, angle: table.rotation + chair.rotation }
}

/** Table top + its chairs (+ a bench volume when drawn as a bench). */
export const tableGroup = (table: ArrangedTable): Box[] => [tableBox(table), ...table.chairs.map((_, index) => chairBox(table, index))]

const obstaclesExcept = (tables: readonly ArrangedTable[], tableId: string): Box[] =>
  tables.filter(table => table.tableId !== tableId).flatMap(tableGroup)

/**
 * Initial arrangement: saved layout when present, otherwise the automatic plan.
 * @param input - Floor tables.
 * @returns Arrangement with room bounds.
 */
export const arrange = (input: readonly ArrangeInput[]): Arrangement => {
  const plan = buildFloorPlan(input)
  const auto = new Map(plan.zones.flatMap(zone => zone.tables.map(table => [table.tableId, { table, section: zone.section }] as const)))
  const tables: ArrangedTable[] = input.map(item => {
    const placed = auto.get(item.tableId)
    const geometry = tableGeometry(item.seats ?? 1)
    const saved = item.layout ?? null
    const chairs = saved?.chairs && saved.chairs.length === geometry.chairs.length
      ? saved.chairs.map(chair => ({ ...chair }))
      : geometry.chairs.map(chair => ({ x: chair.x, z: chair.z, rotation: chair.rotation }))

    return {
      tableId: item.tableId,
      tableName: item.tableName,
      section: item.section?.trim() ? item.section.trim() : 'Sin sección',
      status: item.status,
      seats: geometry.chairs.length,
      kind: geometry.kind,
      width: geometry.width,
      depth: geometry.depth,
      x: saved?.x ?? placed?.table.x ?? 0,
      z: saved?.z ?? placed?.table.z ?? 0,
      rotation: saved?.rotation ?? 0,
      chairs,
      defaultChairs: !(saved?.chairs && saved.chairs.length === geometry.chairs.length),
      automatic: saved === null,
      items: item.items ?? []
    }
  })
  const xs = tables.map(table => Math.abs(table.x)).concat(plan.width / 2)
  const zs = tables.map(table => Math.abs(table.z)).concat(plan.depth / 2)
  const halfX = Math.max(6, ...xs) + 4
  const halfZ = Math.max(5, ...zs) + 4

  const autoPositions: Record<string, Vec> = {}
  auto.forEach(({ table }, tableId) => { autoPositions[tableId] = { x: table.x, z: table.z } })

  return { tables, bounds: { minX: -halfX, maxX: halfX, minZ: -halfZ, maxZ: halfZ }, auto: autoPositions }
}

/** Any manual edit makes the table's arrangement explicit (no longer automatic). */
const replace = (arrangement: Arrangement, next: ArrangedTable, automatic = false): Arrangement => ({
  ...arrangement,
  tables: arrangement.tables.map(table => table.tableId === next.tableId ? { ...next, automatic } : table)
})

/**
 * Drags a whole table (with its chairs): it slides along other furniture and walls.
 * @param arrangement - Current plan.
 * @param tableId - Table.
 * @param delta - Desired translation.
 * @returns New plan.
 */
export const moveTable = (arrangement: Arrangement, tableId: string, delta: Vec): Arrangement => {
  const table = arrangement.tables.find(item => item.tableId === tableId)
  if (!table) {return arrangement}
  const applied = slide(tableGroup(table), delta, obstaclesExcept(arrangement.tables, tableId), arrangement.bounds)
  if (applied.x === 0 && applied.z === 0) {return arrangement}

  return replace(arrangement, { ...table, x: table.x + applied.x, z: table.z + applied.z })
}

/**
 * Drags one chair to a world point: it collides with every table, every other chair
 * (its own table's included) and the walls, and stays within reach of its table.
 * @param arrangement - Current plan.
 * @param tableId - Owner table.
 * @param index - Chair index.
 * @param target - Desired world position.
 * @returns New plan.
 */
export const moveChair = (arrangement: Arrangement, tableId: string, index: number, target: Vec): Arrangement => {
  const table = arrangement.tables.find(item => item.tableId === tableId)
  if (!table || !table.chairs[index]) {return arrangement}
  const current = chairBox(table, index)
  // Keep the target within reach of the table.
  const fromTable = { x: target.x - table.x, z: target.z - table.z }
  const reach = Math.hypot(fromTable.x, fromTable.z)
  const clamped = reach > CHAIR_REACH ? { x: table.x + fromTable.x / reach * CHAIR_REACH, z: table.z + fromTable.z / reach * CHAIR_REACH } : target
  const obstacles = [
    ...obstaclesExcept(arrangement.tables, tableId),
    tableBox(table),
    ...table.chairs.map((_, other) => other).filter(other => other !== index).map(other => chairBox(table, other))
  ]
  const applied = slide([current], { x: clamped.x - current.x, z: clamped.z - current.z }, obstacles, arrangement.bounds)
  if (applied.x === 0 && applied.z === 0) {return arrangement}
  const local = toLocal(table, { x: current.x + applied.x, z: current.z + applied.z })
  const chairs = table.chairs.map((chair, other) => other === index ? { ...chair, x: local.x, z: local.z } : chair)

  return replace(arrangement, { ...table, chairs, defaultChairs: false })
}

/**
 * Rotates a whole table about its center (refused when it would hit something).
 * @param arrangement - Current plan.
 * @param tableId - Table.
 * @param delta - Angle.
 * @returns New plan (unchanged when refused).
 */
export const rotateTable = (arrangement: Arrangement, tableId: string, delta: number): Arrangement => {
  const table = arrangement.tables.find(item => item.tableId === tableId)
  if (!table) {return arrangement}
  const rotated = rotateGroup(tableGroup(table), { x: table.x, z: table.z }, delta, obstaclesExcept(arrangement.tables, tableId), arrangement.bounds)
  if (!rotated) {return arrangement}

  return replace(arrangement, { ...table, rotation: Math.atan2(Math.sin(table.rotation + delta), Math.cos(table.rotation + delta)) })
}

/**
 * Turns one chair in place (refused when it would hit something).
 * @param arrangement - Current plan.
 * @param tableId - Owner table.
 * @param index - Chair index.
 * @param delta - Angle.
 * @returns New plan.
 */
export const rotateChair = (arrangement: Arrangement, tableId: string, index: number, delta: number): Arrangement => {
  const table = arrangement.tables.find(item => item.tableId === tableId)
  if (!table || !table.chairs[index]) {return arrangement}
  const box = chairBox(table, index)
  const obstacles = [...obstaclesExcept(arrangement.tables, tableId), tableBox(table), ...table.chairs.map((_, other) => other).filter(other => other !== index).map(other => chairBox(table, other))]
  if (!rotateGroup([box], { x: box.x, z: box.z }, delta, obstacles, arrangement.bounds)) {return arrangement}
  const chairs = table.chairs.map((chair, other) => other === index ? { ...chair, rotation: chair.rotation + delta } : chair)

  return replace(arrangement, { ...table, chairs, defaultChairs: false })
}

/**
 * Puts a table's chairs back in their default places (if there is room).
 * @param arrangement - Current plan.
 * @param tableId - Table.
 * @returns New plan.
 */
export const resetChairs = (arrangement: Arrangement, tableId: string): Arrangement => {
  const table = arrangement.tables.find(item => item.tableId === tableId)
  if (!table) {return arrangement}
  const next = { ...table, chairs: tableGeometry(table.seats).chairs.map(chair => ({ x: chair.x, z: chair.z, rotation: chair.rotation })), defaultChairs: true }
  if (collides(tableGroup(next), obstaclesExcept(arrangement.tables, tableId))) {return arrangement}

  return replace(arrangement, next)
}

const round = (value: number): number => Math.round(value * 1000) / 1000

/**
 * Layout to persist for a table.
 * @param table - Arranged table.
 * @returns Saved layout.
 */
export const toSavedLayout = (table: ArrangedTable): SavedLayout | null => table.automatic
  ? null
  : {
      x: round(table.x),
      z: round(table.z),
      rotation: round(table.rotation),
      chairs: table.defaultChairs ? null : table.chairs.map(chair => ({ x: round(chair.x), z: round(chair.z), rotation: round(chair.rotation) }))
    }

/**
 * Back to the automatic plan: default place, rotation and chairs (refused when that
 * spot is now taken by a table you moved there).
 * @param arrangement - Current plan.
 * @param tableId - Table.
 * @returns New plan.
 */
export const resetToAutomatic = (arrangement: Arrangement, tableId: string): Arrangement => {
  const table = arrangement.tables.find(item => item.tableId === tableId)
  const spot = arrangement.auto[tableId]
  if (!table || !spot) {return arrangement}
  const next: ArrangedTable = {
    ...table,
    x: spot.x,
    z: spot.z,
    rotation: 0,
    chairs: tableGeometry(table.seats).chairs.map(chair => ({ x: chair.x, z: chair.z, rotation: chair.rotation })),
    defaultChairs: true
  }
  if (collides(tableGroup(next), obstaclesExcept(arrangement.tables, tableId))) {return arrangement}

  return replace(arrangement, next, true)
}

/**
 * Tables whose arrangement differs from the initial one (what «Guardar» sends).
 * @param initial - Plan when editing started.
 * @param current - Edited plan.
 * @returns Changed layouts.
 */
export const changedLayouts = (initial: Arrangement, current: Arrangement): Array<{ tableId: string; layout: SavedLayout | null }> => {
  const before = new Map(initial.tables.map(table => [table.tableId, JSON.stringify(toSavedLayout(table))]))

  return current.tables
    .map(table => ({ tableId: table.tableId, layout: toSavedLayout(table) }))
    .filter(entry => before.get(entry.tableId) !== JSON.stringify(entry.layout))
}

/**
 * Floor rug of each section: the area its tables (and chairs) cover, plus a margin.
 * @param tables - Arranged tables.
 * @returns Sections with their rectangle.
 */
export const sectionAreas = (tables: readonly ArrangedTable[]): Array<{ section: string; x: number; z: number; width: number; depth: number }> => {
  const areas = new Map<string, { minX: number; maxX: number; minZ: number; maxZ: number }>()
  for (const table of tables) {
    const area = areas.get(table.section) ?? { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
    for (const piece of tableGroup(table)) {
      const reach = Math.hypot(piece.hw, piece.hd)
      area.minX = Math.min(area.minX, piece.x - reach)
      area.maxX = Math.max(area.maxX, piece.x + reach)
      area.minZ = Math.min(area.minZ, piece.z - reach)
      area.maxZ = Math.max(area.maxZ, piece.z + reach)
    }
    areas.set(table.section, area)
  }

  return Array.from(areas.entries()).map(([section, area]) => ({
    section,
    x: (area.minX + area.maxX) / 2,
    z: (area.minZ + area.maxZ) / 2,
    width: area.maxX - area.minX + 1,
    depth: area.maxZ - area.minZ + 1
  }))
}
