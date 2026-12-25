import { MockedProvider } from '@apollo/client/testing'
import {
 act, render, waitFor 
} from '@testing-library/react'
import React from 'react'

import Auth from '../../apollo/Auth'
import { isLoggedVar } from '../../apollo/helpers/is-logged-var'
import { ACCESS_REVOKED_FLAG } from '../utils/access/revokeSession'

const mockReplace = jest.fn()
const mockLogout = jest.fn()
const mockRefresh = jest.fn()
const mockSendNotification = jest.fn()
let mockPathname = '/'
let mockMerchant: string | undefined

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams()
}))
jest.mock('npm-pkg-hook', () => ({
  Cookies: { get: (name: string) => (name === 'merchant' ? mockMerchant : undefined) },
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
  return { Context: createContext({ sendNotification: (options: unknown) => mockSendNotification(options) }) }
})

const renderAt = (pathname: string) => {
  mockPathname = pathname
  return render(<MockedProvider><Auth><span /></Auth></MockedProvider>)
}

beforeEach(() => {
  mockMerchant = 'store-stale'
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

it.each(['/plans', '/sales'])('página privada %s sin rastro de sesión: va a /login sin aviso ni llamar al backend', async pathname => {
  mockMerchant = undefined
  renderAt(pathname)
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'))
  expect(mockRefresh).not.toHaveBeenCalled()
  expect(mockLogout).not.toHaveBeenCalled()
})

it('página pública sin rastro de sesión: el visitante la conserva', async () => {
  mockMerchant = undefined
  renderAt('/register')
  await act(async () => { await Promise.resolve() })
  expect(mockReplace).not.toHaveBeenCalled()
  expect(mockRefresh).not.toHaveBeenCalled()
})

it.each([
  ['Sesión expirada', null],
  ['Acceso suspendido', 'Tu acceso fue suspendido.']
])('«%s» se avisa como error', async (title, revokedMessage) => {
  globalThis.sessionStorage.setItem('app.session.expired', 'true')
  if (revokedMessage) {globalThis.sessionStorage.setItem(ACCESS_REVOKED_FLAG, revokedMessage)}
  renderAt('/login')
  await waitFor(() => expect(mockSendNotification).toHaveBeenCalledTimes(1))
  expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({ title, backgroundColor: 'error' }))
})
