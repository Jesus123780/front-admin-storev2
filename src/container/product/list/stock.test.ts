import {
  managesStock, reservedOf, sellableOf, shortageOf, stockStatusOf
} from './stock'

describe('stock del listado (tiempo real)', () => {
  it('lo vendible usa availableStock cuando llega', () => {
    expect(sellableOf({ stock: 7, reservedStock: 3, availableStock: 4 })).toBe(4)
  })

  it('sin availableStock, vendible = físico − reservado, nunca negativo', () => {
    expect(sellableOf({ stock: 7, reservedStock: 3 })).toBe(4)
    expect(sellableOf({ stock: 2, reservedStock: 5 })).toBe(0)
    expect(sellableOf({ stock: 5 })).toBe(5)
  })

  it('reservado y faltante nunca son negativos ni nulos', () => {
    expect(reservedOf({ reservedStock: null })).toBe(0)
    expect(shortageOf({ shortageStock: 3 })).toBe(3)
    expect(shortageOf({})).toBe(0)
  })

  it('el estado se calcula sobre lo vendible e ignora el stockStatus viejo del backend', () => {
    // 7 físicas, 6 en mesas: el backend dice AVAILABLE (sobre lo físico) pero solo queda 1.
    expect(stockStatusOf({ stock: 7, reservedStock: 6, availableStock: 1, stockStatus: 'AVAILABLE' }, 5)).toBe('LOW_STOCK')
    expect(stockStatusOf({ stock: 3, reservedStock: 3, availableStock: 0, stockStatus: 'LOW_STOCK' }, 5)).toBe('OUT_OF_STOCK')
    expect(stockStatusOf({ stock: 20, availableStock: 20 }, 5)).toBe('AVAILABLE')
  })

  it('sin disponibilidad en la fila respeta el stockStatus del backend', () => {
    expect(stockStatusOf({ stock: 3, stockStatus: 'OVERSTOCK' }, 5)).toBe('OVERSTOCK')
  })

  it('sobre-stock se mide contra lo físico y sin control de stock no aplica', () => {
    expect(stockStatusOf({ stock: 30, reservedStock: 10, availableStock: 20, maxStock: 25 }, 5)).toBe('OVERSTOCK')
    expect(stockStatusOf({ manageStock: false, stock: 0, availableStock: 0 }, 5)).toBe('UNMANAGED')
  })

  it('bordes: vendible == mínimo es bajo; stock == máximo o sin máximo no es sobre-stock', () => {
    expect(stockStatusOf({ stock: 5, availableStock: 5 }, 5)).toBe('LOW_STOCK')
    expect(stockStatusOf({ stock: 6, availableStock: 6 }, 5)).toBe('AVAILABLE')
    expect(stockStatusOf({ stock: 25, availableStock: 25, maxStock: 25 }, 5)).toBe('AVAILABLE')
    expect(stockStatusOf({ stock: 99, availableStock: 99, maxStock: 0 }, 5)).toBe('AVAILABLE')
    expect(stockStatusOf({ stock: 99, availableStock: 99, maxStock: null }, 5)).toBe('AVAILABLE')
  })
})

describe('managesStock (mismo criterio que el servidor)', () => {
  it('solo false desactiva el control; null o ausente = gestionado; sin producto = false', () => {
    expect(managesStock({ manageStock: false })).toBe(false)
    expect(managesStock({ manageStock: true })).toBe(true)
    expect(managesStock({ manageStock: null })).toBe(true)
    expect(managesStock({})).toBe(true)
    expect(managesStock(null)).toBe(false)
    expect(managesStock(undefined)).toBe(false)
  })
})

describe('lo apartado por daño no es un pedido', () => {
  it('separa pedidos y apartadas', () => {
    const { orderedOf, setAsideOf } = jest.requireActual<typeof import('./stock')>('./stock')
    expect([orderedOf({ reservedStock: 5, blockedStock: 3 }), setAsideOf({ reservedStock: 5, blockedStock: 3 })]).toEqual([2, 3])
    expect([orderedOf({ reservedStock: 5 }), setAsideOf({ reservedStock: 5 })]).toEqual([5, 0])
    // La suscripción actualiza lo reservado antes que lo apartado: nunca queda negativo.
    expect([orderedOf({ reservedStock: 1, blockedStock: 3 }), setAsideOf({ reservedStock: 1, blockedStock: 3 })]).toEqual([0, 1])
  })
})
