import { inventoryQueriesToResync, shouldResyncInventory } from './inventoryResync'

describe('resincronización del inventario con el stock en tiempo real', () => {
  it('recarga al quedar en vivo tras conectar (primera vez) o reconectar', () => {
    expect(shouldResyncInventory('connecting', 'live')).toBe(true)
    expect(shouldResyncInventory('reconnecting', 'live')).toBe(true)
  })

  it('no recarga mientras sigue en vivo, al perder la conexión, sin permiso o apagado', () => {
    expect(shouldResyncInventory('live', 'live')).toBe(false)
    expect(shouldResyncInventory('live', 'reconnecting')).toBe(false)
    expect(shouldResyncInventory('connecting', 'denied')).toBe(false)
    expect(shouldResyncInventory('idle', 'live')).toBe(false)
  })

  it('solo pide las consultas del inventario que están montadas (evita "Unknown query")', () => {
    expect(inventoryQueriesToResync(['productsInventory', 'productsInventoryTotals', 'tableFloor'])).toEqual(['productsInventory', 'productsInventoryTotals'])
    expect(inventoryQueriesToResync(['productsInventory', undefined])).toEqual(['productsInventory'])
    expect(inventoryQueriesToResync(['tableFloor'])).toEqual([])
  })
})
