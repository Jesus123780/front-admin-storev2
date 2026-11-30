import {
  batchNames, groupBySection, isNameTaken, nextNumber, sectionsOf, suggestNextName, tableShape, toCatalog
} from './table-catalog.utils'

const catalog = toCatalog([
  { tableId: 'a', tableName: 'Mesa 1', seats: 4, section: 'Salón', tableState: 1 },
  { tableId: 'b', tableName: 'Mesa 10', seats: 2, section: 'Terraza', tableState: 0 },
  { tableId: 'c', tableName: 'Mesa 2', seats: 40, section: '', tableState: 1 },
  { tableId: 'd', tableName: 'Barra', seats: 1, section: 'Salón' },
  null
])

describe('catálogo de mesas', () => {
  it('normaliza, ordena con números naturales y limita asientos', () => {
    expect(catalog.map(table => table.tableName)).toEqual(['Mesa 2', 'Barra', 'Mesa 1', 'Mesa 10'])
    expect(catalog.find(table => table.tableId === 'c')?.seats).toBe(30)
    expect(catalog.find(table => table.tableId === 'b')?.active).toBe(false)
  })

  it('sugiere el siguiente nombre libre y detecta duplicados como el servidor', () => {
    expect(nextNumber(catalog)).toBe(11)
    expect(suggestNextName(catalog)).toBe('Mesa 11')
    expect(suggestNextName([])).toBe('Mesa 1')
    expect(isNameTaken(catalog, ' mesa   1 ')).toBe(true)
    expect(isNameTaken(catalog, 'Mesa 1', 'a')).toBe(false)
    expect(isNameTaken(catalog, 'Mesa 3')).toBe(false)
  })

  it('genera nombres en lote con límite', () => {
    expect(batchNames('Terraza', 3, 3)).toEqual(['Terraza 3', 'Terraza 4', 'Terraza 5'])
    expect(batchNames('', 0, 2)).toEqual(['Mesa 1', 'Mesa 2'])
    expect(batchNames('M', 1, 500)).toHaveLength(50)
  })

  it('agrupa por sección y deja «Sin sección» al final', () => {
    const groups = groupBySection(catalog)
    expect(groups.map(group => group.section)).toEqual(['Salón', 'Terraza', 'Sin sección'])
    expect(groups[0]).toMatchObject({ seats: 5 })
    expect(sectionsOf(catalog)).toEqual(['Salón', 'Terraza'])
  })

  it('la vista previa nunca superpone sillas (1 a 30)', () => {
    for (let seats = 1; seats <= 30; seats++) {
      const shape = tableShape(seats)
      expect(shape.seats).toHaveLength(seats)
      for (let i = 0; i < shape.seats.length; i++) {
        for (let j = i + 1; j < shape.seats.length; j++) {
          const distance = Math.hypot(shape.seats[i].x - shape.seats[j].x, shape.seats[i].y - shape.seats[j].y)
          expect(distance).toBeGreaterThanOrEqual(seats <= 8 ? 16 : 10)
        }
      }
      for (const seat of shape.seats) {
        expect(seat.x).toBeGreaterThanOrEqual(0)
        expect(seat.x).toBeLessThanOrEqual(200)
      }
    }
  })
})
