import {
 act, render, screen 
} from '@testing-library/react'

import { MerchantLevelHeader } from './MerchantLevelHeader'

const mockSummary = jest.fn()
const mockAccess = jest.fn()
let signal: ((event: { topics: string[] }) => void) | null = null
const refetch = jest.fn(() => Promise.resolve())

jest.mock('npm-pkg-hook', () => ({
  useRewardsLevelSummary: (...args: unknown[]) => mockSummary(...args),
  useCashRealtime: (_store: string, _enabled: boolean, onSignal: (event: { topics: string[] }) => void) => { signal = onSignal }
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => mockAccess() }))
jest.mock('pkg-components', () => ({
  MerchantLevelChip: ({ level, xp, next, remainingXp, attention, compact }: { level: { name: string }; xp: string; next: { name: string } | null; remainingXp: string | null; attention: string | null; compact: boolean }) => (
    <a href='/rewards'>{`${level.name} ${xp} XP → ${next?.name ?? '-'} faltan ${remainingXp ?? '-'} ${attention ?? 'ok'}${compact ? ' compacto' : ''}`}</a>
  )
}))

const profile = (features: Array<{ key: string; state: string }> = [{ key: 'whatsapp.access', state: 'PROVISIONAL' }], storeId = 'a') => ({
  data: { rewardsProfile: { storeId, xp: '1500', pausedXp: '0', remainingXp: '3500', progressBasisPoints: 0, level: { code: 'silver', name: 'Plata', color: '#999', icon: 'medal' }, next: { code: 'gold', name: 'Oro' }, features } },
  refetch
})

beforeEach(() => {
  jest.useFakeTimers()
  refetch.mockClear()
  mockAccess.mockReturnValue({ storeId: 'a', can: () => true })
})
afterEach(() => jest.useRealTimers())

it('shows the backend level, XP and distance to the next level', () => {
  mockSummary.mockReturnValue(profile())
  render(<MerchantLevelHeader />)
  expect(screen.getByRole('link').textContent).toBe('Plata 1.500 XP → Oro faltan 3.500 ok')
})

it('flags benefits in grace period or paused, paused first', () => {
  mockSummary.mockReturnValue(profile([{ key: 'a', state: 'GRACE_PERIOD' }]))
  const { rerender } = render(<MerchantLevelHeader />)
  expect(screen.getByRole('link').textContent).toContain('GRACE_PERIOD')
  mockSummary.mockReturnValue(profile([{ key: 'a', state: 'GRACE_PERIOD' }, { key: 'b', state: 'RESTRICTED' }]))
  rerender(<MerchantLevelHeader compact />)
  expect(screen.getByRole('link').textContent).toContain('RESTRICTED compacto')
})

it('signals paused XP after the only sale was refunded (current level already lowered by the backend)', () => {
  const p = profile([{ key: 'a', state: 'PROVISIONAL' }])
  mockSummary.mockReturnValue({ ...p, data: { rewardsProfile: { ...p.data.rewardsProfile, xp: '0', pausedXp: '100', level: { code: 'beginner', name: 'Principiante', color: '#999', icon: 'seed' }, next: { code: 'iron', name: 'Hierro' }, remainingXp: '100' } } })
  render(<MerchantLevelHeader />)
  expect(screen.getByRole('link').textContent).toBe('Principiante 0 XP → Hierro faltan 100 XP_PAUSED')
})

it('is hidden without settings.read, while loading or for another store, and never queries without permission', () => {
  mockAccess.mockReturnValue({ storeId: 'a', can: () => false })
  mockSummary.mockReturnValue(profile())
  const { rerender } = render(<MerchantLevelHeader />)
  expect(screen.queryByRole('link')).toBeNull()
  expect(mockSummary).toHaveBeenLastCalledWith('a', false)
  mockAccess.mockReturnValue({ storeId: 'a', can: () => true })
  mockSummary.mockReturnValue({ data: undefined, refetch })
  rerender(<MerchantLevelHeader />)
  expect(screen.queryByRole('link')).toBeNull()
  mockSummary.mockReturnValue(profile(undefined, 'b'))
  rerender(<MerchantLevelHeader />)
  expect(screen.queryByRole('link')).toBeNull()
})

it('refreshes shortly after a committed sale signal, not on other topics', () => {
  mockSummary.mockReturnValue(profile())
  render(<MerchantLevelHeader />)
  act(() => { signal?.({ topics: ['SESSION'] }) })
  act(() => { jest.advanceTimersByTime(3_000) })
  expect(refetch).not.toHaveBeenCalled()
  act(() => { signal?.({ topics: ['SALES'] }); signal?.({ topics: ['SALES', 'PAYMENTS'] }) })
  act(() => { jest.advanceTimersByTime(3_000) })
  expect(refetch).toHaveBeenCalledTimes(1)
})
