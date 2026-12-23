import { gql, InMemoryCache, type TypePolicies } from '@apollo/client'

import { cache as appCache } from './cache'

const CLIENTS = gql`query c($status: String, $page: Int) { getAllClients(status: $status, page: $page) { data { cliId clientName } } }`
const CATEGORIES = gql`query p($productName: String, $max: Int) { getCatProductsWithProduct(productName: $productName, max: $max) { totalCount catProductsWithProduct { carProId pName } } }`

const freshCache = () => new InMemoryCache({ typePolicies: (appCache as unknown as { config: { typePolicies: TypePolicies } }).config.typePolicies })
const clients = (...ids: string[]) => ({ getAllClients: { __typename: 'ResponseClients', data: ids.map(cliId => ({ __typename: 'Clients', cliId, clientName: cliId })) } })
const categories = (...ids: string[]) => ({ getCatProductsWithProduct: { __typename: 'Cat', totalCount: ids.length, catProductsWithProduct: ids.map(carProId => ({ __typename: 'CatRow', carProId, pName: carProId })) } })

describe('políticas de caché', () => {
  it('clientes activos, inactivos y cada página tienen su propia entrada', () => {
    const cache = freshCache()
    cache.writeQuery({ query: CLIENTS, variables: { status: 'active', page: 1 }, data: clients('a') })
    cache.writeQuery({ query: CLIENTS, variables: { status: 'inactive', page: 1 }, data: clients('i') })
    cache.writeQuery({ query: CLIENTS, variables: { status: 'active', page: 2 }, data: clients('b') })
    const read = (status: string, page: number) => cache.readQuery<ReturnType<typeof clients>>({ query: CLIENTS, variables: { status, page } })?.getAllClients.data.map(row => row.cliId)
    expect(read('active', 1)).toEqual(['a'])
    expect(read('inactive', 1)).toEqual(['i'])
    expect(read('active', 2)).toEqual(['b'])
  })

  it('releer la misma página de clientes reemplaza las filas, no las acumula', () => {
    const cache = freshCache()
    const variables = { status: 'active', page: 1 }
    cache.writeQuery({ query: CLIENTS, variables, data: clients('a', 'b') })
    cache.writeQuery({ query: CLIENTS, variables, data: clients('a') })
    expect(cache.readQuery<ReturnType<typeof clients>>({ query: CLIENTS, variables })?.getAllClients.data.map(row => row.cliId)).toEqual(['a'])
  })

  it('buscar por nombre de producto no arrastra categorías de la búsqueda anterior', () => {
    const cache = freshCache()
    cache.writeQuery({ query: CATEGORIES, variables: { productName: 'arroz', max: 10 }, data: categories('granos') })
    cache.writeQuery({ query: CATEGORIES, variables: { productName: 'café', max: 10 }, data: categories('bebidas') })
    const result = cache.readQuery<ReturnType<typeof categories>>({ query: CATEGORIES, variables: { productName: 'café', max: 10 } })
    expect(result?.getCatProductsWithProduct.catProductsWithProduct.map(row => row.carProId)).toEqual(['bebidas'])
  })
})
