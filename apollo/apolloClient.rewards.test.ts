import {
 ApolloLink, gql,Observable 
} from '@apollo/client'

import { initializeApollo } from './apolloClient'

const mockTransport = jest.fn()
const mockRefresh = jest.fn()
let mockStore: string
let mockActor: string

jest.mock('npm-pkg-hook', () => ({
  Cookies: { get: () => mockStore },
  SERVICES: { ADMIN_STORE: 'ADMIN_STORE', ADMIN_SERVER: 'ADMIN_SERVER', WEB_SOCKET_CHAT: 'WEB_SOCKET_CHAT' }
}))
jest.mock('./helpers/session-token', () => ({
  getAccessToken: () => mockToken(mockActor),
  refreshSession: () => mockRefresh()
}))
jest.mock('apollo-upload-client', () => ({
  createUploadLink: () => new ApolloLink(() => new Observable(observer => {
    observer.next(mockTransport())
    observer.complete()
  }))
}))

const query = gql`query RewardsScopeTest { rewardsCoinBalance }`
const options = { query, context: { rewardsScope: 'store-a', queryDeduplication: false }, fetchPolicy: 'no-cache' as const }
const success = { data: { rewardsCoinBalance: 7 } }
const expired = { errors: [{ message: 'Expirada', extensions: { code: 'SESSION_EXPIRED' } }] }
const mockToken = (actor: string) => 'header.' + btoa(JSON.stringify({ sub: actor })) + '.signature'

beforeEach(() => {
  mockStore = 'store-a'
  mockActor = 'actor-a'
  mockTransport.mockReset()
  mockRefresh.mockReset()
})

it('rejects the request before transport if the active tenant differs', async () => {
  mockStore = 'store-b'
  await expect(initializeApollo().query(options)).rejects.toThrow('REWARDS_SESSION_CHANGED')
  expect(mockTransport).not.toHaveBeenCalled()
})

it('retries an expired session only under the original actor and tenant', async () => {
  mockTransport.mockReturnValueOnce(expired).mockReturnValueOnce(success)
  mockRefresh.mockResolvedValueOnce(mockToken('actor-a'))
  await expect(initializeApollo().query(options)).resolves.toMatchObject(success)
  expect(mockTransport).toHaveBeenCalledTimes(2)

  mockTransport.mockClear().mockReturnValueOnce(expired)
  mockRefresh.mockImplementationOnce(async () => {
    mockActor = 'actor-b'
    return mockToken('actor-b')
  })
  await expect(initializeApollo().query(options)).rejects.toThrow('REWARDS_SESSION_CHANGED')
  expect(mockTransport).toHaveBeenCalledTimes(1)
})
