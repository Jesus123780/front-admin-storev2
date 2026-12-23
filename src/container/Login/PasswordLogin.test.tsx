import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'

import { Context } from '../../context/Context'
import { PasswordLogin } from './PasswordLogin'

const mockSetSession = jest.fn()
const mockRegisterDevice = jest.fn()
const mockLoginWithPassword = jest.fn()
const mockQueueNotice = jest.fn()

jest.mock('next/link', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
jest.mock('pkg-components', () => ({
  __esModule: true,
  Button: ({ children, disabled, type }: { children: React.ReactNode, disabled?: boolean, type?: 'submit' | 'button' }) => (
    <button disabled={disabled} type={type ?? 'button'}>{children}</button>
  ),
  InputHooks: ({ name, onChange, value, title }: { name: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void, value: string, title: string }) => (
    <input aria-label={title} name={name} onChange={onChange} value={value} />
  )
}))
jest.mock('npm-pkg-hook', () => ({ useRegisterDeviceUser: () => [mockRegisterDevice] }))
jest.mock('../../../apollo/getDeviceId', () => ({ getDeviceId: jest.fn(() => Promise.resolve('d'.repeat(64))) }))
jest.mock('../../utils/session/useSetSession', () => ({ useSetSession: () => [mockSetSession] }))
jest.mock('../../utils/session/loginWithPassword', () => ({
  loginWithPassword: (...args: unknown[]) => mockLoginWithPassword(...args),
  PasswordLoginError: class extends Error { kind = 'INVALID' }
}))
jest.mock('../../utils/session/sessionNotice', () => ({ queueSessionNotice: (...args: unknown[]) => mockQueueNotice(...args) }))
jest.mock('@/components/AuthBackButton', () => ({ AuthBackButton: () => null }))
jest.mock('@/components/SecurityNote', () => ({ SecurityNote: () => null }))
jest.mock('../PasswordRecovery/PasswordRequirements', () => ({ PasswordRequirements: () => null }))

const renderLogin = () => render(
  <Context.Provider value={{ sendNotification: jest.fn() } as never}>
    <PasswordLogin />
  </Context.Provider>
)

const submit = (container: HTMLElement) => {
  fireEvent.change(container.querySelector('input[name="email"]') as HTMLInputElement, { target: { value: 'ana@comercio.co' } })
  fireEvent.change(container.querySelector('input[name="password"]') as HTMLInputElement, { target: { value: 'Clave-segura-1' } })
  fireEvent.submit(container.querySelector('form') as HTMLFormElement)
}

describe('PasswordLogin: registro del dispositivo', () => {
  // jsdom does not allow stubbing location.assign: the login is complete once the notice is queued.
  beforeEach(() => {
    jest.clearAllMocks()
    mockLoginWithPassword.mockResolvedValue({ cookies: [], storeId: 'store-1' })
  })

  it('registra el dispositivo después de establecer la sesión', async () => {
    const { container } = renderLogin()
    submit(container)
    await waitFor(() => expect(mockQueueNotice).toHaveBeenCalledWith('login'))
    expect(mockSetSession).toHaveBeenCalled()
    expect(mockRegisterDevice).toHaveBeenCalledWith({ deviceId: 'd'.repeat(64) })
    expect(mockSetSession.mock.invocationCallOrder[0]).toBeLessThan(mockRegisterDevice.mock.invocationCallOrder[0])
  })

  it('un fallo del registro no impide el ingreso', async () => {
    mockRegisterDevice.mockRejectedValue(new Error('offline'))
    const { container } = renderLogin()
    submit(container)
    await waitFor(() => expect(mockQueueNotice).toHaveBeenCalledWith('login'))
    expect(screen.queryByText('offline')).not.toBeInTheDocument()
  })
})
