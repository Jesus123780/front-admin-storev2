import { cache } from '../../apollo/cache'

describe('caché Apollo: identidad de StoreOrders', () => {
  it('separa tiendas: el mismo código en dos tiendas son entidades distintas', () => {
    const a = cache.identify({ __typename: 'StoreOrders', idStore: 'store-a', pCodeRef: 'T-1' })
    const b = cache.identify({ __typename: 'StoreOrders', idStore: 'store-b', pCodeRef: 'T-1' })
    expect(a).toBe('StoreOrders:store-a:T-1')
    expect(b).not.toBe(a)
  })

  it('selecciones heredadas sin tienda/código conservan la identidad por id', () => {
    expect(cache.identify({ __typename: 'StoreOrders', id: 42 })).toBe('StoreOrders:42')
    expect(cache.identify({ __typename: 'StoreOrders', pCodeRef: 'T-1' })).toBeUndefined()
  })
})
