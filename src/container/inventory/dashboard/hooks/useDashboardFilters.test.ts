import { act, renderHook } from '@testing-library/react'

import { useDashboardFilters } from './useDashboardFilters'

describe('useDashboardFilters at the merchant midnight', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-31T04:59:30Z'))
  })

  afterEach(() => { jest.useRealTimers() })

  it('moves the default day forward without changing a manually selected date', () => {
    const { result } = renderHook(() => useDashboardFilters({ timezone: 'America/Bogota' }))
    expect(result.current.referenceDate).toBe('2026-12-30')

    act(() => { jest.advanceTimersByTime(60_000) })
    expect(result.current.referenceDate).toBe('2026-12-31')

    act(() => { result.current.setReferenceDate('2026-12-20') })
    act(() => { jest.advanceTimersByTime(86_400_000) })
    expect(result.current.referenceDate).toBe('2026-12-20')

    act(() => { result.current.clearFilters() })
    expect(result.current.referenceDate).toBe('2027-01-01')
  })

  it('keeps an explicitly selected today fixed when midnight arrives', () => {
    const { result } = renderHook(() => useDashboardFilters({ timezone: 'America/Bogota' }))
    act(() => { result.current.setReferenceDate('2026-12-30') })
    act(() => { jest.advanceTimersByTime(60_000) })
    expect(result.current.referenceDate).toBe('2026-12-30')
  })

  it('clears directly to the current merchant day before the next timer tick', () => {
    const { result } = renderHook(() => useDashboardFilters({ timezone: 'America/Bogota' }))
    act(() => { jest.advanceTimersByTime(31_000) })
    expect(result.current.referenceDate).toBe('2026-12-30')
    act(() => { result.current.clearFilters() })
    expect(result.current.referenceDate).toBe('2026-12-31')
  })
})
