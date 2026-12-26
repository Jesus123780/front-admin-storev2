import {
 ApolloLink, ApolloProvider, gql, Observable, useMutation
} from '@apollo/client'
import { act, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'

import { onLicenseRequired } from '../src/utils/license/licenseRequired'
import { initializeApollo } from './apolloClient'

const mockTransport = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  Cookies: { get: () => 'store-a' },
  SERVICES: { ADMIN_STORE: 'ADMIN_STORE', ADMIN_SERVER: 'ADMIN_SERVER', WEB_SOCKET_CHAT: 'WEB_SOCKET_CHAT' }
}))
jest.mock('./helpers/session-token', () => ({ getAccessToken: () => '', refreshSession: jest.fn() }))
jest.mock('./uploadLink', () => ({
  createUploadLink: () => new ApolloLink(() => new Observable(observer => {
    observer.next(mockTransport())
    observer.complete()
  }))
}))

const MUTATION = gql`mutation LicenseTest { registerExpense { success } }`
const wrapper = ({ children }: { children: ReactNode }) => {
  const props = { client: initializeApollo(), children }
  return createElement(ApolloProvider, props)
}
const send = async () => {
  const { result } = renderHook(() => useMutation(MUTATION), { wrapper })
  let answer: unknown
  await act(async () => { answer = await result.current[0]() })
  return answer
}
const rejected = (code: string) => ({ data: null, errors: [{ message: 'Elige un plan para continuar.', extensions: { code } }] })

it('sin plan, la mutación no lanza: resuelve sin datos y el motivo se anuncia una vez por ráfaga', async () => {
  const heard = jest.fn()
  const stop = onLicenseRequired(heard)
  mockTransport.mockReturnValue(rejected('LICENSE_REQUIRED'))
  const answer = await send()
  expect((answer as { data?: { registerExpense?: unknown } | null }).data?.registerExpense).toBeUndefined()
  await send()
  expect(heard.mock.calls).toEqual([['Elige un plan para continuar.']])
  stop()
})

it('otros rechazos no hablan del plan', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
  const heard = jest.fn()
  const stop = onLicenseRequired(heard)
  mockTransport.mockReturnValue(rejected('FORBIDDEN'))
  await send()
  expect(heard).not.toHaveBeenCalled()
  stop()
  jest.restoreAllMocks()
})
