import { toUnitInventoryRow, unitRowKey } from './unitRows'

describe('toUnitInventoryRow', () => {
  it('usa la fila de ProductFood del producto tal cual, con tipo e id original', () => {
    const row = toUnitInventoryRow({
      id: 'p1',
      kind: 'PRODUCT',
      name: 'Agua',
      stock: 23,
      product: { pId: 'p1', pName: 'Agua', ProBarCode: '7701', pCode: 'GEN-1', carProId: 'c1', maxStock: 5, totalSold: 2 }
    })
    expect(row).toMatchObject({ kind: 'PRODUCT', unitId: 'p1', pId: 'p1', ProBarCode: '7701', carProId: 'c1', maxStock: 5, totalSold: 2 })
  })

  it('complemento: solo sus datos; lo que no aplica queda undefined (sin inventar valores)', () => {
    const row = toUnitInventoryRow({
      id: 'ex1', kind: 'EXTRA', name: 'Queso', stock: 4, price: 500, minStock: 0, image: 'q.png',
      updatedAt: '2026-12-20T10:00:00.000Z', ownerId: 'p1', ownerName: 'Agua', reservedStock: 1, availableStock: 3, shortageStock: 0
    })
    expect(row).toMatchObject({
      kind: 'EXTRA', unitId: 'ex1', pId: 'ex1', pName: 'Queso', ProPrice: 500, ProImage: 'q.png', stock: 4,
      manageStock: true, availableStock: 3, ownerName: 'Agua', ownerId: 'p1'
    })
    for (const field of ['carProId', 'ProBarCode', 'pCode', 'ProDescuento', 'totalSold', 'maxStock', 'getAllAvailableProduct'] as const) {
      expect(row[field]).toBeUndefined()
    }
  })

  it('clave compuesta por tipo e id: un producto y un complemento con el mismo id no colisionan', () => {
    expect(unitRowKey({ kind: 'PRODUCT', unitId: 'x' })).not.toBe(unitRowKey({ kind: 'EXTRA', unitId: 'x' }))
  })
})
