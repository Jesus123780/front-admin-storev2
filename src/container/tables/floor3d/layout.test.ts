import { buildFloorPlan, tableGeometry } from './layout'

const table = (tableId: string, section: string | null, seats: number) => ({ tableId, tableName: `Mesa ${tableId}`, seats, section, status: 'AVAILABLE' as const })

describe('plano 3D automático', () => {
  it('una silla por asiento y ninguna silla encima de otra (1–30)', () => {
    for (let seats = 1; seats <= 30; seats++) {
      const { chairs } = tableGeometry(seats)
      expect(chairs).toHaveLength(seats)
      for (let i = 0; i < chairs.length; i++) {
        for (let j = i + 1; j < chairs.length; j++) {
          expect(Math.hypot(chairs[i].x - chairs[j].x, chairs[i].z - chairs[j].z)).toBeGreaterThanOrEqual(0.45)
        }
      }
    }
  })

  it('agrupa por sección («Sin sección» al final) y las zonas no se superponen', () => {
    const plan = buildFloorPlan([table('1', 'Terraza', 4), table('2', null, 2), table('3', 'Salón', 12), table('4', 'Salón', 4)])
    expect(plan.zones.map(zone => zone.section)).toEqual(['Salón', 'Terraza', 'Sin sección'])
    for (let i = 1; i < plan.zones.length; i++) {
      const prev = plan.zones[i - 1]
      const zone = plan.zones[i]
      expect(zone.x - zone.width / 2).toBeGreaterThan(prev.x + prev.width / 2)
    }
  })

  it('las mesas quedan dentro de su zona y separadas entre sí', () => {
    const plan = buildFloorPlan(Array.from({ length: 10 }, (_, i) => table(String(i + 1), 'Salón', i === 1 ? 12 : 4)))
    const [zone] = plan.zones
    for (const placed of zone.tables) {
      for (const chair of placed.chairs) {
        expect(Math.abs(placed.x + chair.x - zone.x)).toBeLessThan(zone.width / 2)
        expect(Math.abs(placed.z + chair.z - zone.z)).toBeLessThan(zone.depth / 2)
      }
    }
    for (let i = 0; i < zone.tables.length; i++) {
      for (let j = i + 1; j < zone.tables.length; j++) {
        expect(Math.hypot(zone.tables[i].x - zone.tables[j].x, zone.tables[i].z - zone.tables[j].z)).toBeGreaterThan(1.5)
      }
    }
  })

  it('sin mesas: plano vacío', () => {
    expect(buildFloorPlan([])).toEqual({ zones: [], width: 0, depth: 0 })
  })
})
