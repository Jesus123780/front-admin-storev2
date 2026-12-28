import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { ForgotPassword } from './ForgotPassword'

const fetchRecoveryOptions = jest.fn()

jest.mock('../../utils/session/passwordReset', () => ({
  fetchRecoveryOptions: () => fetchRecoveryOptions(),
  requestPasswordReset: jest.fn()
}))
jest.mock('../../utils/session/nextPath', () => ({ safeNextPath: () => null, withNext: (path: string) => path }))
jest.mock('@/components/AuthBackButton', () => ({ AuthBackButton: () => null }))
jest.mock('./AuthNextSteps', () => ({ AuthNextSteps: () => null }))
jest.mock('./WhatsappRecovery', () => ({ WhatsappRecovery: ({ emailLink }: { emailLink: boolean }) => <p data-email-link={emailLink}>flujo whatsapp</p> }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('pkg-components', () => ({
  Button: ({ children, type = 'button' }: { children: React.ReactNode, type?: 'button' | 'submit' }) => <button type={type}>{children}</button>,
  InputHooks: ({ title }: { title: string }) => <label>{title}<input /></label>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  PhoneInput: ({ id, onChangeDetails }: { id: string, onChangeDetails: (d: { internationalNumber: string, isValid: boolean }) => void }) =>
    <input id={id} onChange={event => onChangeDetails({ internationalNumber: event.target.value, isValid: event.target.value.replace(/\D/g, '').length >= 10 })} />,
  Icon: () => null,
  getGlobalStyle: () => ''
}))

describe('ForgotPassword', () => {
  beforeEach(() => { jest.clearAllMocks() })

  it('sin proveedor de correo: solo WhatsApp, sin opción de enlace', async () => {
    fetchRecoveryOptions.mockResolvedValue({ email: false, whatsapp: true })
    render(<ForgotPassword />)
    expect(screen.getByText('flujo whatsapp')).toBeInTheDocument()
    // Deja resolver las opciones del backend antes de afirmar que no hay correo.
    await act(async () => { await Promise.resolve() })
    expect(fetchRecoveryOptions).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Prefiero recibir un enlace por correo')).toBeNull()
    expect(screen.getByText('flujo whatsapp')).toHaveAttribute('data-email-link', 'false')
    expect(screen.getByText(/WhatsApp que el comercio registró para tu cuenta/)).toBeInTheDocument()
  })

  it('con proveedor de correo: ofrece alternar a enlace por correo', async () => {
    fetchRecoveryOptions.mockResolvedValue({ email: true, whatsapp: true })
    render(<ForgotPassword />)
    const link = await screen.findByText('Prefiero recibir un enlace por correo')
    expect(screen.getByText('flujo whatsapp')).toHaveAttribute('data-email-link', 'true')
    fireEvent.click(link)
    expect(screen.queryByText('flujo whatsapp')).toBeNull()
    expect(screen.getByText('Enviar enlace')).toBeInTheDocument()
    expect(screen.getByText('Prefiero recibir un código por WhatsApp')).toBeInTheDocument()
  })

  it('orienta al propietario a entrar con Google antes de intentar', async () => {
    fetchRecoveryOptions.mockResolvedValue({ email: false, whatsapp: true })
    render(<ForgotPassword />)
    await act(async () => { await Promise.resolve() })
    expect(screen.getByRole('complementary', { name: '¿Eres el propietario?' })).toHaveTextContent(/Entra con Google.*Configuración → Mi perfil/)
    expect(screen.getByRole('link', { name: 'Entrar con Google' })).toHaveAttribute('href', '/login')
  })
})
