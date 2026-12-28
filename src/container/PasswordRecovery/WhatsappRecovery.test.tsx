import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import { minutesUntil, WhatsappRecovery } from './WhatsappRecovery'

const startWhatsappRecovery = jest.fn()
const verifyWhatsappRecovery = jest.fn()
const resetPassword = jest.fn()

jest.mock('../../utils/session/passwordReset', () => ({
  startWhatsappRecovery: (...args: unknown[]) => startWhatsappRecovery(...args),
  verifyWhatsappRecovery: (...args: unknown[]) => verifyWhatsappRecovery(...args),
  resetPassword: (...args: unknown[]) => resetPassword(...args)
}))

jest.mock('./AuthNextSteps', () => ({ AuthNextSteps: () => <nav>siguientes pasos</nav> }))
jest.mock('./PasswordFields', () => ({
  PasswordFields: ({ onPasswordChange, onConfirmChange }: { onPasswordChange: (v: string) => void, onConfirmChange: (v: string) => void }) => (
    <>
      <input aria-label='nueva' onChange={event => onPasswordChange(event.target.value)} />
      <input aria-label='confirmar' onChange={event => onConfirmChange(event.target.value)} />
    </>
  )
}))

jest.mock('pkg-components', () => ({
  Button: ({ children, disabled, type = 'button', onClick }: { children: React.ReactNode, disabled?: boolean, type?: 'button' | 'submit', onClick?: () => void }) =>
    <button disabled={disabled} type={type} onClick={onClick}>{children}</button>,
  InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) =>
    <label>{title}<input value={value} onChange={onChange} /></label>,
  PhoneInput: ({ id, onChangeDetails }: { id: string, onChangeDetails: (d: { internationalNumber: string, isValid: boolean }) => void }) =>
    <input id={id} onChange={event => onChangeDetails({ internationalNumber: event.target.value, isValid: event.target.value.replace(/\D/g, '').length >= 10 })} />,
  InputOTPHook: ({ autoFocus, onChangeOTP }: { autoFocus?: boolean, onChangeOTP: (value: string) => void }) =>
    <input aria-label='código' autoFocus={autoFocus} onChange={event => onChangeOTP(event.target.value)} />,
  Icon: () => null,
  getGlobalStyle: () => ''
}))

const fillIdentity = () => {
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'ana@test.co' } })
  fireEvent.change(screen.getByLabelText('Tu número de WhatsApp'), { target: { value: '300 123 4567' } })
  fireEvent.click(screen.getByText('Enviarme un código por WhatsApp'))
}

describe('WhatsappRecovery', () => {
  beforeEach(() => { jest.clearAllMocks() })

  it('no solicita un código si el correo tiene solo números', () => {
    render(<WhatsappRecovery emailLink={false} next={null} />)

    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: '2353452345325423' } })
    fireEvent.change(screen.getByLabelText('Tu número de WhatsApp'), { target: { value: '300 123 4567' } })
    fireEvent.click(screen.getByText('Enviarme un código por WhatsApp'))

    expect(startWhatsappRecovery).not.toHaveBeenCalled()
  })

  it('flujo completo: código por WhatsApp → nueva contraseña', async () => {
    startWhatsappRecovery.mockResolvedValue({ status: 'CODE_SENT', challenge: 'c'.repeat(43), maskedPhone: '+57 ••• 4567', storeName: 'Remo', expiresAt: '', sendsLeft: 3, attemptsLeft: 5 })
    verifyWhatsappRecovery.mockResolvedValue({ status: 'VERIFIED', resetToken: 'r'.repeat(43), expiresAt: '' })
    resetPassword.mockResolvedValue(undefined)

    render(<WhatsappRecovery emailLink={false} next={null} />)
    fillIdentity()

    expect(await screen.findByText('+57 ••• 4567')).toBeInTheDocument()
    expect(startWhatsappRecovery).toHaveBeenCalledWith('ana@test.co', '300 123 4567')
    expect(screen.getByText(/Tienes 5 intentos para escribirlo/)).toHaveTextContent('puedes pedir 3 códigos más esta hora')

    fireEvent.change(screen.getByLabelText('código'), { target: { value: '123456' } })
    fireEvent.click(screen.getByText('Verificar código'))

    await screen.findByText(/Verificamos tu WhatsApp/)
    fireEvent.change(screen.getByLabelText('nueva'), { target: { value: 'Clave-segura1' } })
    fireEvent.change(screen.getByLabelText('confirmar'), { target: { value: 'Clave-segura1' } })
    fireEvent.click(screen.getByText('Guardar contraseña'))

    await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('r'.repeat(43), 'Clave-segura1'))
    expect(await screen.findByText('siguientes pasos')).toBeInTheDocument()
  })

  it.each([
    [{ status: 'NOT_MATCHED' }, 'No encontramos una cuenta con esos datos'],
    [{ status: 'SUSPENDED', storeName: 'Remo' }, 'Tu acceso a Remo está suspendido'],
    [{ status: 'INVITED', storeName: 'Remo' }, 'Aún no activas tu cuenta en Remo'],
    [{ status: 'TOO_MANY_REQUESTS', retryAfterMinutes: 42 }, 'Te quedan 0 envíos por ahora. Usa el último código que te llegó o pide otro en 42 minutos.'],
    [{ status: 'RATE_LIMITED', storeName: 'Remo' }, 'El WhatsApp de Remo alcanzó su límite de envíos'],
    [{ status: 'REVOKED', storeName: 'Remo' }, 'Ya no tienes acceso a Remo'],
    [{ status: 'NO_SENDER', storeName: 'Remo' }, 'Remo no tiene su WhatsApp conectado']
  ])('informa el caso %j', async (result, text) => {
    startWhatsappRecovery.mockResolvedValue(result)
    render(<WhatsappRecovery emailLink={false} next={null} />)
    fillIdentity()
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.queryByLabelText('código')).toBeNull()
  })

  it('código incorrecto muestra los intentos restantes', async () => {
    startWhatsappRecovery.mockResolvedValue({ status: 'CODE_SENT', challenge: 'c'.repeat(43), maskedPhone: '+57 ••• 4567', storeName: 'Remo', expiresAt: '' })
    verifyWhatsappRecovery.mockResolvedValue({ status: 'INVALID_CODE', attemptsLeft: 2 })

    render(<WhatsappRecovery emailLink={false} next={null} />)
    fillIdentity()
    fireEvent.change(await screen.findByLabelText('código'), { target: { value: '000000' } })
    fireEvent.click(screen.getByText('Verificar código'))

    expect(await screen.findByText('Te quedan 2 intentos.')).toBeInTheDocument()
  })
  it.each([true, false])('orienta al propietario; el enlace por correo solo se nombra si se ofrece (%s)', async emailLink => {
    startWhatsappRecovery.mockResolvedValue({ status: 'NOT_MATCHED' }); render(<WhatsappRecovery emailLink={emailLink} next={null} />)
    expect(screen.getByText(/Si el comercio es tuyo, entra con Google/).textContent?.includes('enlace por correo')).toBe(emailLink)
    fillIdentity(); const body = await screen.findByText(/propietario.*Entra con Google.*crear tu contraseña en Configuración → Mi perfil/)
    expect(body.textContent?.includes('«Prefiero recibir un enlace por correo»')).toBe(emailLink)
  })

  it('NOT_MATCHED orienta a quien aún no activó su cuenta hacia el enlace de invitación', async () => {
    startWhatsappRecovery.mockResolvedValue({ status: 'NOT_MATCHED' })
    render(<WhatsappRecovery emailLink={false} next={null} />)
    fillIdentity()
    expect(await screen.findByText(/Si aún no activas tu cuenta, usa el enlace de invitación/)).toBeInTheDocument()
  })

  it('marca el paso actual con aria-current y mueve el foco al cambiar de paso, no al montar', async () => {
    startWhatsappRecovery.mockResolvedValue({ status: 'CODE_SENT', challenge: 'c'.repeat(43), maskedPhone: '+57 ••• 4567', storeName: 'Remo', expiresAt: '' })
    render(<WhatsappRecovery emailLink={false} next={null} />)

    expect(screen.getByText('Tus datos').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Código').closest('li')).not.toHaveAttribute('aria-current')
    expect(document.body).toHaveFocus()

    fillIdentity()
    await screen.findByLabelText('código')

    expect(screen.getByText('Código').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Tus datos').closest('li')).not.toHaveAttribute('aria-current')
    // El autoFocus del OTP se respeta: el contenedor no le roba el foco.
    expect(screen.getByLabelText('código')).toHaveFocus()

    fireEvent.click(screen.getByText('Cambiar mis datos'))
    expect(screen.getByText('Tus datos').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByLabelText('Correo electrónico').closest('[tabindex="-1"]')).toHaveFocus()
  })

  it('muestra el vencimiento que informa el servidor y cae a 5 minutos si falta', async () => {
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString()
    startWhatsappRecovery.mockResolvedValue({ status: 'CODE_SENT', challenge: 'c'.repeat(43), maskedPhone: '+57 ••• 4567', storeName: 'Remo', expiresAt })
    render(<WhatsappRecovery emailLink={false} next={null} />)
    fillIdentity()
    expect(await screen.findByText(/Vence en 10 minutos\./)).toBeInTheDocument()

    expect(minutesUntil('', 0)).toBeNull()
    expect(minutesUntil('no-es-fecha', 0)).toBeNull()
    expect(minutesUntil(new Date(1000).toISOString(), 5000)).toBeNull()
    expect(minutesUntil(new Date(30_000).toISOString(), 0)).toBe(1)
  })
})
