import {
 EXTRA_STOCK, fetchCurrentStock, stockEntry 
} from './ExtraEditDialog'

jest.mock('pkg-components', () => ({}))
jest.mock('../../../components/CatalogGallery', () => ({ CatalogGallery: () => null }))

const clientWith = (rows: Array<{ exPid: string, stock: number | string | null }>) => ({
  query: jest.fn().mockResolvedValue({ data: { ExtProductFoodsAll: rows } })
})

describe('fetchCurrentStock', () => {
  it('reads the stock as it is now (not cached) so the entry is added on top of it', async () => {
    // Opened with 5, one unit sold meanwhile: +2 must target 6, not 7.
    const client = clientWith([{ exPid: 'other', stock: 50 }, { exPid: 'x1', stock: 4 }])

    const current = await fetchCurrentStock(client, 'p1', 'x1')

    expect(current + 2).toBe(6)
    expect(client.query).toHaveBeenCalledWith({ query: EXTRA_STOCK, variables: { pId: 'p1' }, fetchPolicy: 'no-cache' })
  })

  it('truncates and floors the stock at zero', async () => {
    expect(await fetchCurrentStock(clientWith([{ exPid: 'x1', stock: '3.9' }]), 'p1', 'x1')).toBe(3)
    expect(await fetchCurrentStock(clientWith([{ exPid: 'x1', stock: -2 }]), 'p1', 'x1')).toBe(0)
  })

  it('refuses to save when the current stock cannot be read', async () => {
    await expect(fetchCurrentStock(clientWith([]), 'p1', 'x1')).rejects.toThrow('No se pudo leer el stock actual')
    await expect(fetchCurrentStock(clientWith([{ exPid: 'x1', stock: 4 }]), null, 'x1')).rejects.toThrow('No se pudo leer el stock actual')
  })
})

describe('stockEntry', () => {
  it('adds the units on top of the current stock and stays quiet when it did not change', () => {
    expect(stockEntry(5, 2, 5)).toEqual({ stock: 7, notice: null })
  })

  it('reports the real final stock when another operation changed it while editing', () => {
    // Shown 5, a sale left 4: +2 saves 6 and says so.
    expect(stockEntry(4, 2, 5)).toEqual({
      stock: 6,
      notice: 'Stock actualizado a 6 (otra operación cambió el stock mientras editabas).'
    })
  })

  it('turning stock control on keeps the stored stock as the base', () => {
    expect(stockEntry(10, 3, 10)).toEqual({ stock: 13, notice: null })
    expect(stockEntry(0, 3, 0)).toEqual({ stock: 3, notice: null })
  })
})
