import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { AccountLinkRequestError } from '../../../utils/session/accountLinks'
import { AccountSecurityPanel } from './AccountSecurityPanel'

const fetchAccountSecurity = jest.fn(); const confirmWithGoogle = jest.fn(); const requestPasswordToken = jest.fn(); const navigateTo = jest.fn()
let google = true

jest.mock('../../../utils/session/accountSecurity', () => ({
  fetchAccountSecurity: () => fetchAccountSecurity(), confirmWithGoogle: (...args: unknown[]) => confirmWithGoogle(...args),
  requestPasswordToken: (...args: unknown[]) => requestPasswordToken(...args)
}))
jest.mock('../../../utils/session/accountLinks', () => ({ AccountLinkRequestError: class extends Error { constructor (message: string, readonly code?: string, readonly status?: number) { super(message) } } }))
jest.mock('../../../utils/session/identityBroker', () => ({ googleConfirmationEnabled: () => google }))
jest.mock('../../../utils/session/navigate', () => ({ navigateTo: (path: string) => navigateTo(path) }))
jest.mock('pkg-components', () => ({
  Icon: () => null,
  Button: ({ children, disabled }: { children: React.ReactNode, disabled?: boolean }) => <button disabled={disabled} type='submit'>{children}</button>,
  InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: React.ChangeEventHandler<HTMLInputElement> }) => <input aria-label={title} value={value} onChange={onChange} />
}))

const account = (over = {}) => ({ email: 'dueno@test.co', hasPassword: false, ...over })
const open = async (over = {}) => { fetchAccountSecurity.mockResolvedValue(account(over)); await act(async () => { render(<AccountSecurityPanel />) }) }
const click = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }

beforeEach(() => { jest.resetAllMocks(); google = true; confirmWithGoogle.mockResolvedValue('prueba'); requestPasswordToken.mockResolvedValue('token-1') })

describe('Seguridad de la cuenta', () => {
  it('quien entra con Google crea su contraseña confirmando con Google', async () => {
    await open(); await click('Crear contraseña')
    expect(screen.queryByLabelText('Contraseña actual')).not.toBeInTheDocument()
    await click('Confirmar con Google')
    expect(confirmWithGoogle).toHaveBeenCalledWith({ action: 'PASSWORD' }, undefined, expect.any(AbortSignal)); expect(requestPasswordToken).toHaveBeenCalledWith({ proof: 'prueba' }); expect(navigateTo).toHaveBeenCalledWith('/reset-password/token-1')
  })
  it('sin red al confirmar con Google no muestra el texto técnico', async () => {
    confirmWithGoogle.mockRejectedValue(new TypeError('Failed to fetch')); await open(); await click('Crear contraseña'); await click('Confirmar con Google')
    expect(screen.getByRole('alert')).toHaveTextContent(/^No pudimos conectar con el servidor/); expect(requestPasswordToken).not.toHaveBeenCalled()
  })
  it('sin red al pedir crear la contraseña tampoco muestra el texto técnico', async () => {
    requestPasswordToken.mockRejectedValue(new TypeError('Load failed')); await open(); await click('Crear contraseña'); await click('Confirmar con Google')
    expect(screen.getByRole('alert')).toHaveTextContent(/^No pudimos conectar con el servidor/); expect(navigateTo).not.toHaveBeenCalled()
  })
  it.each(['cancelar', 'salir'])('al %s deja de esperar a Google: ni navega ni muestra error', async how => {
    confirmWithGoogle.mockImplementation(async (_what: unknown, _store: unknown, signal: AbortSignal) => await new Promise((_resolve, reject) => { signal.addEventListener('abort', () => { reject(new Error('cancelada')) }) }))
    fetchAccountSecurity.mockResolvedValue(account()); let unmount = () => {}
    await act(async () => { ({ unmount } = render(<AccountSecurityPanel />)) }); await click('Crear contraseña'); await click('Confirmar con Google')
    if (how === 'cancelar') {await click('Cancelar'); expect(screen.queryByRole('alert')).not.toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Crear contraseña' })).toBeEnabled()} else {await act(async () => { unmount() })}
    expect((confirmWithGoogle.mock.lastCall?.[2] as AbortSignal).aborted).toBe(true); expect(requestPasswordToken).not.toHaveBeenCalled(); expect(navigateTo).not.toHaveBeenCalled()
  })
  it('cancelar durante la última petición no navega; después, con la contraseña, sí', async () => {
    let deliver: (token: string) => void = () => undefined
    requestPasswordToken.mockImplementationOnce(async () => await new Promise<string>(resolve => { deliver = resolve })); await open({ hasPassword: true })
    await click('Cambiar contraseña'); await click('Confirmar con Google'); await click('Cancelar'); await act(async () => { deliver('token-tarde') }); expect(navigateTo).not.toHaveBeenCalled()
    await click('Cambiar contraseña'); fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'buena' } }); await click('Confirmar con contraseña'); expect(navigateTo).toHaveBeenCalledWith('/reset-password/token-1')
  })
  it('con acceso temporal explica qué hacer y no ofrece reintentar', async () => {
    fetchAccountSecurity.mockRejectedValue(new AccountLinkRequestError('x', 'NOT_LINKED', 403)); await act(async () => { render(<AccountSecurityPanel />) })
    expect(screen.getByText(/acceso temporal/)).toBeInTheDocument(); expect(screen.queryByRole('button')).not.toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('sin Google confirma con la contraseña actual, que no queda en pantalla si falla', async () => {
    google = false; requestPasswordToken.mockRejectedValue(new Error('La contraseña actual no es correcta.')); await open({ hasPassword: true }); await click('Cambiar contraseña')
    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'mala' } }); await click('Confirmar con contraseña')
    expect(requestPasswordToken).toHaveBeenCalledWith({ password: 'mala' }); expect(screen.getByRole('alert')).toHaveTextContent('no es correcta'); expect(screen.getByLabelText('Contraseña actual')).toHaveValue(''); expect(navigateTo).not.toHaveBeenCalled()
  })
  it('si no carga, permite reintentar', async () => {
    fetchAccountSecurity.mockRejectedValueOnce(new Error('Sin conexión')); await act(async () => { render(<AccountSecurityPanel />) })
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión'); fetchAccountSecurity.mockResolvedValue(account()); await click('Reintentar'); expect(screen.getByText('Contraseña')).toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
