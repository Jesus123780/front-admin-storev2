import {
 ApolloLink, execute, gql, Observable 
} from '@apollo/client'

import { accessLink } from './accessLink'
import { resetAccessSnapshot, setAccessSnapshot } from './accessStore'

jest.mock('npm-pkg-hook', () => {
  type Policy = { kind: string, anyOf: string[] }
  return {
    evaluateOperation: (policy: Policy | undefined, access: { isOwner: boolean, permissions: Record<string, string[]> } | null) => {
      if (!policy) {return 'unknown'}
      if (policy.kind === 'member') {return access ? 'allow' : 'deny'}
      if (policy.kind !== 'permission') {return 'allow'}
      if (access?.isOwner) {return 'allow'}
      return policy.anyOf.some(grant => {
        const [view, action] = grant.split('.')
        return access?.permissions?.[view]?.includes(action)
      }) ? 'allow' : 'deny'
    }
  }
})

const policies = new Map([
  ['QUERY:getCashSessions', { name: 'getCashSessions', type: 'QUERY', kind: 'permission', anyOf: ['finance.read'] }],
  ['QUERY:getAllSalesStore', { name: 'getAllSalesStore', type: 'QUERY', kind: 'permission', anyOf: ['orders.read'] }],
  ['MUTATION:createRoleMutation', { name: 'createRoleMutation', type: 'MUTATION', kind: 'permission', anyOf: ['roles.create'] }]
] as const)

const cashier = { isOwner: false, permissions: { orders: ['read', 'create'] } } as never

const run = (query: ReturnType<typeof gql>) => {
  const network = jest.fn(() => Observable.of({ data: { fromNetwork: true } }))
  const link = ApolloLink.from([accessLink, new ApolloLink(network)])
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw Apollo result in tests
  return new Promise<{ result: any, network: jest.Mock }>((resolve, reject) => {
    execute(link, { query }).subscribe({ next: result => resolve({ result, network }), error: reject })
  })
}

describe('accessLink', () => {
  afterEach(() => resetAccessSnapshot())

  it('no envía consultas cuyo único campo está denegado y responde null', async () => {
    setAccessSnapshot({ ready: true, idStore: 's1', access: cashier, policies: policies as never })
    const { result, network } = await run(gql`query { getCashSessions { id } }`)
    expect(network).not.toHaveBeenCalled()
    expect(result.data).toEqual({ getCashSessions: null })
  })

  it('una mutación denegada devuelve FORBIDDEN sin llamar al servidor', async () => {
    setAccessSnapshot({ ready: true, idStore: 's1', access: cashier, policies: policies as never })
    const { result, network } = await run(gql`mutation { createRoleMutation(input: {}) { success } }`)
    expect(network).not.toHaveBeenCalled()
    expect(result.errors[0].extensions.code).toBe('FORBIDDEN')
  })

  it('operaciones permitidas, mixtas o desconocidas sí van al servidor', async () => {
    setAccessSnapshot({ ready: true, idStore: 's1', access: cashier, policies: policies as never })
    expect((await run(gql`query { getAllSalesStore { id } }`)).network).toHaveBeenCalled()
    expect((await run(gql`query { getAllSalesStore { id } getCashSessions { id } }`)).network).toHaveBeenCalled()
    expect((await run(gql`query { legacyThing { id } }`)).network).toHaveBeenCalled()
  })

  it('no bloquea nada mientras los permisos no están listos', async () => {
    const { network } = await run(gql`query { getCashSessions { id } }`)
    expect(network).toHaveBeenCalled()
  })
})
