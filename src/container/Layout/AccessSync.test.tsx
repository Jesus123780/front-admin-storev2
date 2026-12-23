import { render } from '@testing-library/react'

import { revokeSession } from '../../utils/access/revokeSession'

import { AccessSync } from './AccessSync'

type AccessEvent = { kind: 'REVOKED' | 'CHANGED', message: string, reason?: string }
let isOwner = false
let subscribedStore: string | null | undefined
let onEvent: ((event: AccessEvent) => void) | null = null
const cache = { evict: jest.fn((_options: { fieldName: string }) => true), gc: jest.fn() }
const refetchQueries = jest.fn(async () => [])

jest.mock('@apollo/client', () => ({ useApolloClient: () => ({ cache, refetchQueries, query: jest.fn() }) }))
jest.mock('npm-pkg-hook', () => ({
  useMyAccess: () => ({ access: { isOwner, permissions: {} }, loading: false }),
  useRbacPermissionCatalog: () => ({ operations: new Map(), loading: false }),
  useAccessRealtime: ({ idStore, onEvent: handler }: { idStore?: string | null, onEvent: (event: AccessEvent) => void }) => { subscribedStore = idStore; onEvent = handler }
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
    const evicted = cache.evict.mock.calls.map(([arg]) => arg.fieldName)
    expect(evicted).toEqual(expect.arrayContaining(['tableFloor', 'tableSession', 'pendingSales', 'inventoryCommitmentLocator', 'inventoryCommitments']))
    expect(cache.gc).toHaveBeenCalled()
    expect(refetchQueries).toHaveBeenCalledWith({ include: expect.arrayContaining(['myAccess', 'tableFloor', 'pendingSales', 'inventoryCommitmentLocator', 'inventoryCommitments', 'productInventoryDetail']) })
  })
})

describe('AccessSync — dispositivo revocado', () => {
  beforeEach(() => { jest.clearAllMocks(); isOwner = false })

  it.each([false, true])('cierra la sesión al instante (dueño: %s)', (owner) => {
    isOwner = owner
    render(<AccessSync idStore='store-1' />)
    expect(subscribedStore).toBe('store-1')
    onEvent?.({ kind: 'REVOKED', reason: 'DEVICE_REVOKED', message: 'Este dispositivo fue desvinculado.' })
    expect(revokeSession).toHaveBeenCalledWith('Este dispositivo fue desvinculado.')
  })

  it('al dueño no le afectan los eventos de membresía', () => {
    isOwner = true
    render(<AccessSync idStore='store-1' />)
    onEvent?.({ kind: 'CHANGED', message: 'Rol actualizado' })
    expect(refetchQueries).not.toHaveBeenCalled()
    expect(revokeSession).not.toHaveBeenCalled()
  })
})
