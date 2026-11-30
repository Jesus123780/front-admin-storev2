/**
 * Automatic 3D floor plan (meters) while tables have no saved position:
 * each section is a zone (side by side), tables in a grid inside it, chairs
 * around each table. Pure: tested without WebGL.
 */
export type FloorStatus = 'AVAILABLE' | 'OCCUPIED' | 'PAYMENT_PENDING' | 'INACTIVE'

export interface FloorInput {
  tableId: string
  tableName: string
  seats?: number | null
  section?: string | null
  status: FloorStatus
}

/** Seat around a table; `side` lets the scene draw a bench on the long back side (as in the reference). */
export interface Chair { x: number; z: number; rotation: number; side: 'front' | 'back' | 'head' }
export interface PlacedTable {
  tableId: string
  tableName: string
  status: FloorStatus
  seats: number
  /** square: small table (dark top). rect: long table (light top, bench on the back when ≥3 there). */
  kind: 'square' | 'rect'
  /** Length (x) × depth (z) of the top. */
  width: number
  depth: number
  x: number
  z: number
  chairs: Chair[]
}
export interface Zone { section: string; x: number; z: number; width: number; depth: number; tables: PlacedTable[] }
export interface FloorPlan { zones: Zone[]; width: number; depth: number }

const CHAIR_GAP = 0.45
const SEAT_PITCH = 0.62
const AISLE = 1.3
const ZONE_GAP = 1.6
const MARGIN = 0.8

const clampSeats = (value: unknown): number => Math.max(1, Math.min(30, Math.trunc(Number(value)) || 1))

/**
 * Table size and chairs (relative to the table center), modeled on a café layout:
 * up to 4 seats a square table with one chair per side; more, a long table with
 * chairs in front, the rest on the back side (bench) and heads from 10 seats.
 * @param seats - Seats (1–30).
 * @returns Shape.
 */
export const tableGeometry = (seats: number): Pick<PlacedTable, 'kind' | 'width' | 'depth' | 'chairs'> => {
  const count = clampSeats(seats)
  if (count <= 4) {
    const size = 0.8
    const offset = size / 2 + CHAIR_GAP
    const sides: Chair[] = [
      { x: 0, z: offset, rotation: Math.PI, side: 'front' },
      { x: 0, z: -offset, rotation: 0, side: 'back' },
      { x: -offset, z: 0, rotation: Math.PI / 2, side: 'head' },
      { x: offset, z: 0, rotation: -Math.PI / 2, side: 'head' }
    ]

    return { kind: 'square', width: size, depth: size, chairs: sides.slice(0, count) }
  }
  const heads = count >= 10 ? 2 : 0
  const front = Math.ceil((count - heads) / 2)
  const back = count - heads - front
  const width = Math.max(1.4, front * SEAT_PITCH + 0.2)
  const depth = 0.85
  const chairs: Chair[] = []
  const row = (n: number, z: number, rotation: number, side: Chair['side']) => {
    for (let index = 0; index < n; index++) {chairs.push({ x: -width / 2 + 0.1 + SEAT_PITCH * (index + 0.5) + (front - n) * SEAT_PITCH / 2, z, rotation, side })}
  }
  row(front, depth / 2 + CHAIR_GAP, Math.PI, 'front')
  row(back, -depth / 2 - CHAIR_GAP, 0, 'back')
  if (heads === 2) {
    chairs.push({ x: -width / 2 - CHAIR_GAP, z: 0, rotation: Math.PI / 2, side: 'head' })
    chairs.push({ x: width / 2 + CHAIR_GAP, z: 0, rotation: -Math.PI / 2, side: 'head' })
  }

  return { kind: 'rect', width, depth, chairs }
}

/**
 * Builds the plan: zones left to right (alphabetical, «Sin sección» last).
 * @param tables - Floor tables.
 * @returns Plan centered on the origin.
 */
export const buildFloorPlan = (tables: readonly FloorInput[]): FloorPlan => {
  const bySection = new Map<string, FloorInput[]>()
  for (const table of tables) {
    const section = table.section?.trim() ? table.section.trim() : 'Sin sección'
    bySection.set(section, [...(bySection.get(section) ?? []), table])
  }
  const sections = Array.from(bySection.keys()).sort((a, b) => (a === 'Sin sección' ? 1 : 0) - (b === 'Sin sección' ? 1 : 0) || a.localeCompare(b, 'es'))

  let cursor = 0
  const zones: Zone[] = sections.map(section => {
    const items = (bySection.get(section) ?? []).slice().sort((a, b) => a.tableName.localeCompare(b.tableName, 'es', { numeric: true }))
    const shapes = items.map(item => ({ item, shape: tableGeometry(clampSeats(item.seats)) }))
    const footprint = (shape: ReturnType<typeof tableGeometry>) => ({
      w: shape.width + (shape.kind === 'square' || shape.chairs.length >= 10 ? CHAIR_GAP * 2 + 0.6 : 0.4),
      d: shape.depth + CHAIR_GAP * 2 + 0.6
    })
    const cellW = Math.max(...shapes.map(({ shape }) => footprint(shape).w)) + AISLE
    const cellD = Math.max(...shapes.map(({ shape }) => footprint(shape).d)) + AISLE
    const cols = Math.max(1, Math.ceil(Math.sqrt(items.length * (cellD / cellW))))
    const rows = Math.ceil(items.length / cols)
    const width = cols * cellW + MARGIN * 2
    const depth = rows * cellD + MARGIN * 2
    const zone: Zone = {
      section,
      x: cursor + width / 2,
      z: 0,
      width,
      depth,
      tables: shapes.map(({ item, shape }, index) => ({
        tableId: item.tableId,
        tableName: item.tableName,
        status: item.status,
        seats: clampSeats(item.seats),
        ...shape,
        x: cursor + MARGIN + cellW * ((index % cols) + 0.5),
        z: -depth / 2 + MARGIN + cellD * (Math.floor(index / cols) + 0.5)
      }))
    }
    cursor += width + ZONE_GAP

    return zone
  })
  const total = Math.max(0, cursor - ZONE_GAP)
  // Center the whole plan on the origin.
  for (const zone of zones) {
    zone.x -= total / 2
    for (const table of zone.tables) {table.x -= total / 2}
  }

  return { zones, width: total, depth: Math.max(0, ...zones.map(zone => zone.depth)) }
}
