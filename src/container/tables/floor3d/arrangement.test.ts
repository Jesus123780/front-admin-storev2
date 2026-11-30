import {
  arrange, chairBox, changedLayouts, moveChair, moveTable, resetToAutomatic, rotateChair, rotateTable, tableBox, tableGroup, toLocal, toWorld
} from './arrangement'
import { collides } from './collision'

const input = (tableId: string, seats: number, extra: Record<string, unknown> = {}) => ({
  tableId, tableName: `Mesa ${tableId}`, seats, section: 'Salón', status: 'AVAILABLE' as const, ...extra
})
const overlapFree = (plan: ReturnType<typeof arrange>) => {
  for (const table of plan.tables) {
    const others = plan.tables.filter(other => other.tableId !== table.tableId).flatMap(tableGroup)
    expect(collides(tableGroup(table), others)).toBe(false)
  }
}

describe('organizar el salón', () => {
  it('local ↔ mundo son inversos', () => {
    const table = { x: 2, z: -1, rotation: 0.7 }
    const world = toWorld(table, { x: 0.5, z: 0.3 })
    const back = toLocal(table, world)
    expect(back.x).toBeCloseTo(0.5)
    expect(back.z).toBeCloseTo(0.3)
  })

  it('usa la distribución guardada y si no, la automática sin choques', () => {
    const plan = arrange([input('1', 4), input('2', 12), input('3', 2, { layout: { x: 5, z: 2, rotation: 0.5, chairs: null } })])
    expect(plan.tables.find(t => t.tableId === '3')).toMatchObject({ x: 5, z: 2, rotation: 0.5, defaultChairs: true })
    overlapFree(arrange([input('1', 4), input('2', 12), input('4', 8)]))
  })

  it('arrastrar una mesa hacia otra la detiene en el contacto con sus sillas', () => {
    let plan = arrange([input('1', 4, { layout: { x: -4, z: 0, rotation: 0, chairs: null } }), input('2', 4, { layout: { x: 0, z: 0, rotation: 0, chairs: null } })])
    plan = moveTable(plan, '1', { x: 6, z: 0 })
    overlapFree(plan)
    expect(plan.tables[0].x).toBeLessThan(-1.5)
  })

  it('las sillas se mueven con la mesa y giran con ella', () => {
    let plan = arrange([input('1', 4, { layout: { x: 0, z: 0, rotation: 0, chairs: null } })])
    const before = chairBox(plan.tables[0], 0)
    plan = moveTable(plan, '1', { x: 1, z: 0 })
    expect(chairBox(plan.tables[0], 0).x).toBeCloseTo(before.x + 1)
    plan = rotateTable(plan, '1', Math.PI / 2)
    expect(plan.tables[0].rotation).toBeCloseTo(Math.PI / 2)
    overlapFree(plan)
  })

  it('una silla no atraviesa su mesa ni otra silla y no se aleja demasiado', () => {
    let plan = arrange([input('1', 4, { layout: { x: 0, z: 0, rotation: 0, chairs: null } })])
    const table = plan.tables[0]
    // Front chair dragged through the table to the other side.
    plan = moveChair(plan, '1', 0, { x: 0, z: -3 })
    const chair = chairBox(plan.tables[0], 0)
    expect(collides([chair], [tableBox(table)])).toBe(false)
    expect(chair.z).toBeGreaterThan(0)
    // Far away: clamped to the reach.
    plan = moveChair(plan, '1', 2, { x: -10, z: 0 })
    expect(Math.hypot(chairBox(plan.tables[0], 2).x, chairBox(plan.tables[0], 2).z)).toBeLessThanOrEqual(1.81)
    expect(plan.tables[0].defaultChairs).toBe(false)
    plan = rotateChair(plan, '1', 2, 0.4)
    expect(plan.tables[0].chairs[2].rotation).toBeCloseTo(Math.PI / 2 + 0.4)
  })

  it('girar una mesa larga contra otra se rechaza', () => {
    let plan = arrange([input('1', 12, { layout: { x: 0, z: 0, rotation: 0, chairs: null } }), input('2', 2, { layout: { x: 0, z: 2.6, rotation: 0, chairs: null } })])
    plan = rotateTable(plan, '1', Math.PI / 2)
    expect(plan.tables[0].rotation).toBe(0)
  })

  it('solo se guardan las mesas que cambiaron; sillas por defecto viajan como null', () => {
    const initial = arrange([input('1', 4, { layout: { x: 0, z: 0, rotation: 0, chairs: null } }), input('2', 2, { layout: { x: 5, z: 0, rotation: 0, chairs: null } })])
    let plan = moveTable(initial, '2', { x: 1, z: 0 })
    expect(changedLayouts(initial, plan)).toEqual([{ tableId: '2', layout: { x: 6, z: 0, rotation: 0, chairs: null } }])
    plan = moveChair(plan, '1', 0, { x: 0.3, z: 1.2 })
    const changed = changedLayouts(initial, plan)
    expect(changed.map(entry => entry.tableId)).toEqual(['1', '2'])
    expect(changed[0].layout?.chairs).toHaveLength(4)
  })

  it('«Automática» devuelve la mesa a su sitio y se guarda como null', () => {
    const initial = arrange([input('1', 4), input('2', 4, { layout: { x: 9, z: 0, rotation: 0.3, chairs: null } })])
    expect(initial.tables[0].automatic).toBe(true)
    let plan = moveTable(initial, '1', { x: 0.5, z: 0 })
    expect(plan.tables[0].automatic).toBe(false)
    plan = resetToAutomatic(plan, '2')
    expect(plan.tables[1]).toMatchObject({ automatic: true, rotation: 0, x: initial.auto['2'].x })
    const changes = changedLayouts(initial, plan)
    expect(changes).toEqual([
      { tableId: '1', layout: { x: expect.any(Number), z: expect.any(Number), rotation: 0, chairs: null } },
      { tableId: '2', layout: null }
    ])
  })
})
