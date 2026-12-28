import {
  ApolloClient, ApolloLink, ApolloProvider, InMemoryCache, Observable
} from '@apollo/client'
import {
 act, renderHook, waitFor 
} from '@testing-library/react'
import React from 'react'

import { refreshPendingCorrections, usePendingCorrections } from './pendingCorrections'

const setup = (skip = false) => {
  const server = { ids: ['a', 'b'], calls: 0 }
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(() => {
      server.calls += 1
      return Observable.of({ data: { saleCorrections: server.ids.map(id => ({ __typename: 'SaleCorrection', id })) } })
    })
  })
  const { result } = renderHook(() => usePendingCorrections({ skip, pollMs: 60_000 }), {
    wrapper: ({ children }: { children: React.ReactNode }) => <ApolloProvider client={client}>{children}</ApolloProvider>
  })
  return { client, result, server }
}

describe('correcciones pendientes', () => {
  it('cuenta las del servidor y baja al resolver una', async () => {
    const { client, result, server } = setup()
    await waitFor(() => { expect(result.current).toBe(2) })
    server.ids = ['b']
    act(() => { refreshPendingCorrections(client) })
    await waitFor(() => { expect(result.current).toBe(1) })
  })

  it('sin permiso no consulta', () => {
    const { result, server } = setup(true)
    expect(result.current).toBe(0)
    expect(server.calls).toBe(0)
  })
})
