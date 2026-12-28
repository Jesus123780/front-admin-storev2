import { renderHook } from '@testing-library/react'

import { useNumberLocaleSync } from './useNumberLocaleSync'

const mockSetCurrency = jest.fn((value: string) => value)
let mockSettings: Record<string, unknown> = {}
jest.mock('pkg-components', () => ({
  DEFAULT_NUMBER_CURRENCY: 'COP', DEFAULT_NUMBER_LOCALE: 'es-CO', isNumberLocale: () => true,
  setNumberLocale: (value: string) => value, setNumberCurrency: (value: string) => mockSetCurrency(value)
}))
jest.mock('../../hooks/useAppSettings', () => ({ useStoreSettings: () => ({ settings: mockSettings, loading: false }) }))

it('una moneda antigua, guardada en el comercio o en este navegador, se lee como COP', () => {
  mockSettings = { numberFormat: 'en-US', currency: 'USD' }
  window.localStorage.setItem('app.numberFormat', JSON.stringify({ locale: 'en-US', currency: 'EUR' }))
  expect(renderHook(() => useNumberLocaleSync('s1')).result.current).toBe('en-US|COP')
  expect(renderHook(() => useNumberLocaleSync(null)).result.current).toBe('en-US|COP')
  expect(new Set(mockSetCurrency.mock.calls.flat())).toEqual(new Set(['COP']))
  expect(JSON.parse(window.localStorage.getItem('app.numberFormat') ?? '')).toEqual({ locale: 'en-US' })
})
