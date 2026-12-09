import { renderHook } from '@testing-library/react'

import { useRefreshOnSales } from './useRefreshOnSales'

let emit: (event: { topics: string[] }) => void = () => undefined
const subscribed = jest.fn()
jest.mock('npm-pkg-hook', () => ({
  useCashRealtime: (storeId: string, enabled: boolean, onSignal: (event: { topics: string[] }) => void) => {
    subscribed(storeId, enabled)
    emit = onSignal
  }
}))

describe('useRefreshOnSales', () => {
  beforeEach(() => { jest.useFakeTimers(); subscribed.mockClear() })
  afterEach(() => { jest.useRealTimers() })

  it('una ráfaga de ventas refresca una sola vez; otros temas no', () => {
    const refresh = jest.fn()
    renderHook(() => { useRefreshOnSales('store-1', true, refresh, 500) })
    expect(subscribed).toHaveBeenLastCalledWith('store-1', true)
    emit({ topics: ['SESSION'] })
    emit({ topics: ['SALES'] })
    jest.advanceTimersByTime(300)
    emit({ topics: ['SALES', 'PAYMENTS'] })
    jest.advanceTimersByTime(499)
    expect(refresh).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('sin comercio no se suscribe', () => {
    renderHook(() => { useRefreshOnSales(null, true, jest.fn()) })
    expect(subscribed).toHaveBeenLastCalledWith('', false)
  })
})
