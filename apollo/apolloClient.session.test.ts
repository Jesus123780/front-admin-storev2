import {
  ApolloLink, gql, Observable
} from '@apollo/client'

import { initializeApollo } from './apolloClient'
import { isLoggedVar } from './helpers/is-logged-var'

const mockTransport = jest.fn()
const mockRefresh = jest.fn()
const mockNavigate = jest.fn()

jest.mock('../src/utils/session/navigate', () => ({ navigateTo: (path: string) => mockNavigate(path) }))

jest.mock('npm-pkg-hook', () => ({
  Cookies: { get: (name: string) => (name === 'merchant' ? 'store-stale' : undefined) },
  SERVICES: { ADMIN_STORE: 'ADMIN_STORE', ADMIN_SERVER: 'ADMIN_SERVER', WEB_SOCKET_CHAT: 'WEB_SOCKET_CHAT' }
}))
jest.mock('./helpers/session-token', () => ({
  getAccessToken: () => null,
  clearAccessToken: () => undefined,
  refreshSession: () => mockRefresh()
}))
jest.mock('apollo-upload-client', () => ({
  createUploadLink: () => new ApolloLink(() => new Observable(observer => {
    observer.next(mockTransport())
    observer.complete()
  }))
}))

const query = gql`query SessionProbe { ping }`
const options = { query, fetchPolicy: 'no-cache' as const }
const unauthenticated = { errors: [{ message: 'No autenticado', extensions: { code: 'UNAUTHENTICATED' } }] }

beforeEach(() => {
  mockTransport.mockReset().mockReturnValue(unauthenticated)
  mockRefresh.mockReset().mockResolvedValue(null)
  isLoggedVar({ state: false, expired: false, message: '', code: '' })
  document.cookie = 'merchant=store-stale; path=/'
})

// La salida por ruta pública ocurre antes del guard de ráfaga (5 s): cada caso es independiente.
it('en una ruta pública (invitación) con cookies residuales solo las limpia: no expira ni redirige', async () => {
  globalThis.history.pushState({}, '', '/invitation/tok-1')
  // The anonymous retry answers; its own error reaches the page, without a second retry.
  const result = await initializeApollo().query({ ...options, errorPolicy: 'all' })
  expect(result.errors?.[0]?.message).toBe('No autenticado')
  expect(mockTransport).toHaveBeenCalledTimes(2)
  expect(isLoggedVar().expired).toBe(false)
  expect(document.cookie).not.toContain('merchant=')
})

it('en una ruta pública (acceso temporal) reintenta una vez como visitante si la sesión vieja no se renueva', async () => {
  globalThis.history.pushState({}, '', '/access/tok-2')
  mockTransport
    .mockReturnValueOnce({ errors: [{ message: 'Session expired', extensions: { code: 'SESSION_EXPIRED' } }] })
    .mockReturnValueOnce({ data: { ping: 'ok' } })
  const result = await initializeApollo().query(options)
  expect(result.data).toEqual({ ping: 'ok' })
  expect(mockTransport).toHaveBeenCalledTimes(2)
  expect(isLoggedVar().expired).toBe(false)
})

it('en una ruta protegida marca la sesión como expirada (cierre + /login)', async () => {
  globalThis.history.pushState({}, '', '/dashboard')
  await expect(initializeApollo().query(options)).rejects.toBeTruthy()
  expect(isLoggedVar().expired).toBe(true)
})

it('dispositivo no vinculado en una ruta protegida: va a vincular y conserva la sesión', async () => {
  globalThis.history.pushState({}, '', '/dashboard?x=1')
  mockTransport.mockReturnValue({ errors: [{ message: 'Este dispositivo no está vinculado al comercio.', extensions: { code: 'DEVICE_NOT_PAIRED' } }] })
  await initializeApollo().query({ ...options, errorPolicy: 'all' })
  expect(mockNavigate).toHaveBeenCalledWith('/pair?next=%2Fdashboard%3Fx%3D1')
  expect(isLoggedVar().expired).toBe(false)
  expect(mockRefresh).not.toHaveBeenCalled()
})
