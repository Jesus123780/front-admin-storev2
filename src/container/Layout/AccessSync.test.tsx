import { render } from '@testing-library/react'

import { AccessSync } from './AccessSync'

type AccessEvent = { kind: 'REVOKED' | 'CHANGED', message: string }
let onEvent: ((event: AccessEvent) => void) | null = null
const cache = { evict: jest.fn(() => true), gc: jest.fn() }
const refetchQueries = jest.fn(async () => [])

jest.mock('@apollo/client', () => ({ useApolloClient: () => ({ cache, refetchQueries, query: jest.fn() }) }))
jest.mock('npm-pkg-hook', () => ({
  useMyAccess: () => ({ access: { isOwner: false, permissions: {} }, loading: false }),
  useRbacPermissionCatalog: () => ({ operations: new Map(), loading: false }),
  useAccessRealtime: ({ onEvent: handler }: { onEvent: (event: AccessEvent) => void }) => { onEvent = handler }
}))
jest.mock('../../context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: jest.fn() }) }
})
jest.mock('../../utils/access/accessStore', () => ({ resetAccessSnapshot: jest.fn(), setAccessSnapshot: jest.fn() }))
jest.mock('../../utils/access/revokeSession', () => ({ revokeSession: jest.fn() }))
jest.mock('../../utils/access/storeQueries', () => ({ MY_STORES: {} }))

describe('AccessSync — cambio de rol', () => {
  it('borra de la caché los datos filtrados por alcance y los vuelve a pedir', () => {
    render(<AccessSync idStore='store-1' />)
    onEvent?.({ kind: 'CHANGED', message: 'Rol actualizado' })
    const evicted = cache.evict.mock.calls.map(([arg]) => (arg as { fieldName: string }).fieldName)
    expect(evicted).toEqual(expect.arrayContaining(['tableFloor', 'tableSession', 'pendingSales', 'inventoryCommitmentLocator', 'inventoryCommitments']))
    expect(cache.gc).toHaveBeenCalled()
    expect(refetchQueries).toHaveBeenCalledWith({ include: expect.arrayContaining(['myAccess', 'tableFloor', 'pendingSales', 'inventoryCommitmentLocator', 'inventoryCommitments', 'productInventoryDetail']) })
  })
})
