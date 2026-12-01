import { gql, InMemoryCache } from '@apollo/client'

import { evictScopedData } from './scopedCache'

describe('evictScopedData', () => {
  it('borra solo los datos que dependen del alcance (mesas, pendientes, localizador)', () => {
    const cache = new InMemoryCache()
    cache.writeQuery({ query: gql`query { tableFloor { tableId } }`, data: { tableFloor: [{ __typename: 'FloorTable', tableId: 't1' }] } })
    cache.writeQuery({ query: gql`query { pendingSales { id } }`, data: { pendingSales: [] } })
    cache.writeQuery({ query: gql`query { inventoryCommitments(unitType: "PRODUCT", unitId: "p1") { reservationId } }`, data: { inventoryCommitments: [] } })
    cache.writeQuery({ query: gql`query { myAccess { idStore } }`, data: { myAccess: { __typename: 'MyAccess', idStore: 's1' } } })

    expect(evictScopedData(cache).sort()).toEqual(['inventoryCommitments', 'pendingSales', 'tableFloor'])
    const root = cache.extract().ROOT_QUERY as Record<string, unknown>
    expect(root.tableFloor).toBeUndefined()
    expect(root.pendingSales).toBeUndefined()
    expect(Object.keys(root).some(key => key.startsWith('inventoryCommitments'))).toBe(false)
    expect(root.myAccess).toBeDefined()
  })
})
