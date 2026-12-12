import {
  act, render, screen
} from '@testing-library/react'

import { MerchantLevelHeader } from './MerchantLevelHeader'

const mockQuery = jest.fn()
const mockAccess = jest.fn()
const mockClient = { query: mockQuery }

jest.mock('@apollo/client', () => ({ useApolloClient: () => mockClient }))
jest.mock('npm-pkg-hook', () => {
  const { gql } = jest.requireActual('@apollo/client')
  return { REWARDS_LEVEL_SUMMARY: gql`query RewardsLevelSummary { rewardsProfile { storeId } }` }
})
jest.mock('@/context/AccessContext', () => ({ useAccess: () => mockAccess() }))
jest.mock('pkg-components', () => ({
  MerchantLevelChip: ({ level, xp, next, remainingXp, attention, compact }: { level: { name: string }, xp: string, next: { name: string } | null, remainingXp: string | null, attention: string | null, compact: boolean }) => (
    <a href='/rewards'>{`${level.name} ${xp} XP → ${next?.name ?? '-'} faltan ${remainingXp ?? '-'} ${attention ?? 'ok'}${compact ? ' compacto' : ''}`}</a>
  )
}))

const profile = (features: Array<{ key: string, state: string }> = [{ key: 'whatsapp.access', state: 'PROVISIONAL' }], storeId = 'a') => ({
  data: { rewardsProfile: { storeId, xp: '1500', pausedXp: '0', remainingXp: '3500', progressBasisPoints: 0, level: { code: 'silver', name: 'Plata', color: '#999', icon: 'medal' }, next: { code: 'gold', name: 'Oro' }, features } }
})

const advance = async (ms: number) => {
  await act(async () => { jest.advanceTimersByTime(ms) })
}

beforeEach(() => {
  jest.useFakeTimers()
  mockQuery.mockReset().mockResolvedValue(profile())
  mockAccess.mockReturnValue({ storeId: 'a', can: () => true })
})
afterEach(() => jest.useRealTimers())

it('reads once after startup, with no polling or refresh on focus', async () => {
  const { rerender } = render(<MerchantLevelHeader />)
  expect(mockQuery).not.toHaveBeenCalled()
  await advance(2_000)
  expect(mockQuery).toHaveBeenCalledTimes(1)
  expect(mockQuery).toHaveBeenCalledWith(expect.objectContaining({
    fetchPolicy: 'no-cache',
    context: expect.objectContaining({ rewardsScope: 'a', queryDeduplication: false })
  }))
  expect(screen.getByRole('link').textContent).toBe('Plata 1.500 XP → Oro faltan 3.500 ok')
  rerender(<MerchantLevelHeader compact paused />)
  expect(screen.getByRole('link').textContent).toContain('compacto')
  rerender(<MerchantLevelHeader compact />)
  act(() => { window.dispatchEvent(new Event('focus')) })
  await advance(120_000)
  expect(mockQuery).toHaveBeenCalledTimes(1)
})

it('defers the read when the POS opens before the background load', async () => {
  const { rerender } = render(<MerchantLevelHeader />)
  await advance(1_000)
  rerender(<MerchantLevelHeader paused />)
  await advance(60_000)
  expect(mockQuery).not.toHaveBeenCalled()
  rerender(<MerchantLevelHeader />)
  await advance(2_000)
  expect(mockQuery).toHaveBeenCalledTimes(1)
})

it('does not query without settings.read', async () => {
  mockAccess.mockReturnValue({ storeId: 'a', can: () => false })
  render(<MerchantLevelHeader />)
  await advance(60_000)
  expect(mockQuery).not.toHaveBeenCalled()
  expect(screen.queryByRole('link')).toBeNull()
})

it('discards results from the previous store after switching', async () => {
  let resolvePrevious: ((result: ReturnType<typeof profile>) => void) | undefined
  mockQuery.mockReturnValueOnce(new Promise(resolve => { resolvePrevious = resolve }))
  const { rerender } = render(<MerchantLevelHeader />)
  await advance(2_000)
  mockAccess.mockReturnValue({ storeId: 'b', can: () => true })
  mockQuery.mockResolvedValueOnce(profile([{ key: 'a', state: 'RESTRICTED' }], 'b'))
  rerender(<MerchantLevelHeader />)
  await act(async () => { resolvePrevious?.(profile()) })
  expect(screen.queryByRole('link')).toBeNull()
  await advance(2_000)
  expect(mockQuery).toHaveBeenCalledTimes(2)
  expect(mockQuery).toHaveBeenLastCalledWith(expect.objectContaining({
    context: expect.objectContaining({ rewardsScope: 'b' })
  }))
  expect(screen.getByRole('link').textContent).toContain('RESTRICTED')
})

it('shows paused XP from the backend', async () => {
  const p = profile()
  mockQuery.mockResolvedValue({ data: { rewardsProfile: { ...p.data.rewardsProfile, xp: '0', pausedXp: '100' } } })
  render(<MerchantLevelHeader />)
  await advance(2_000)
  expect(screen.getByRole('link').textContent).toContain('XP_PAUSED')
})

it('stays out of Apollo refetches of active queries', async () => {
  const {
    ApolloClient, ApolloLink, InMemoryCache, Observable
  } = jest.requireActual<typeof import('@apollo/client')>('@apollo/client')
  const operations: string[] = []
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(operation => new Observable(observer => {
      operations.push(operation.operationName)
      observer.next(profile())
      observer.complete()
    }))
  })
  mockQuery.mockImplementation(options => client.query(options))

  render(<MerchantLevelHeader />)
  await advance(2_000)
  await act(async () => { await client.refetchQueries({ include: 'active' }) })
  expect(operations).toEqual(['RewardsLevelSummary'])
  client.stop()
})
