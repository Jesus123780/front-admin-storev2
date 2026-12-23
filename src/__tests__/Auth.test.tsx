import { MockedProvider } from '@apollo/client/testing'
import { render, waitFor } from '@testing-library/react'
import React from 'react'

import Auth from '../../apollo/Auth'
import { isLoggedVar } from '../../apollo/helpers/is-logged-var'

const mockReplace = jest.fn()
const mockLogout = jest.fn()
const mockRefresh = jest.fn()
let mockPathname = '/'

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams()
}))
jest.mock('npm-pkg-hook', () => ({
  Cookies: { get: (name: string) => (name === 'merchant' ? 'store-stale' : undefined) },
  useLogout: () => ({ onClickLogout: mockLogout })
}))
jest.mock('../../apollo/helpers/session-token', () => ({
  getAccessToken: () => null,
  hasUsableAccessToken: () => false,
  refreshSession: () => mockRefresh(),
  shouldProactivelyRefresh: () => false
}))
jest.mock('@/context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: () => undefined }) }
})

const renderAt = (pathname: string) => {
  mockPathname = pathname
  return render(<MockedProvider><Auth><span /></Auth></MockedProvider>)
}

beforeEach(() => {
  mockReplace.mockReset()
  mockLogout.mockReset().mockResolvedValue(undefined)
  mockRefresh.mockReset().mockResolvedValue(false)
  globalThis.sessionStorage.clear()
  isLoggedVar({ state: false, expired: false, message: '', code: '' })
  document.cookie = 'merchant=store-stale; path=/'
})

it('invitación con un comercio residual y refresh fallido: limpia las cookies sin expirar ni ir a /login', async () => {
  renderAt('/invitation/tok-1')
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled())
  await waitFor(() => expect(document.cookie).not.toContain('merchant='))
  expect(isLoggedVar().expired).toBe(false)
  expect(mockReplace).not.toHaveBeenCalled()
  expect(mockLogout).not.toHaveBeenCalled()
})

it('ruta protegida con cookies obsoletas y refresh fallido: cierra la sesión y va a /login (E6-06)', async () => {
  renderAt('/dashboard')
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login?sessionExpired=true'))
  expect(mockLogout).toHaveBeenCalledWith({ redirect: false })
})
