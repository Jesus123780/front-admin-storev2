import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

const redeem = jest.fn()
const startChallenge = jest.fn()
const handleSession = jest.fn()
const refetch = jest.fn(async () => undefined)
const pairThisDevice = jest.fn()
let preview: Record<string, unknown> | null = null

jest.mock('npm-pkg-hook', () => ({
  useEmployeeAccessPreview: () => ({ preview, loading: false, refetch }),
  useEmployeeAccessRedemption: () => ({ redeem, startChallenge, sendingCode: false, redeeming: false }),
  useSetSession: () => [handleSession],
  encryptSession: () => 'encrypted'
}))

jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, type = 'button', disabled }: { children: React.ReactNode, onClick?: () => void, type?: 'button' | 'submit', disabled?: boolean }) =>
    <button disabled={disabled} type={type} onClick={onClick}>{children}</button>,
  InputHooks: ({ title, value, onChange, type }: { title: string, value: string, type?: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) =>
    <label>{title}<input type={type ?? 'text'} value={value} onChange={onChange} /></label>,
  Icon: () => null,
  InputOTPHook: ({ onChangeOTP }: { onChangeOTP: (value: string) => void }) =>
    <label>Código<input onChange={event => onChangeOTP(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Tag: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  getGlobalStyle: () => ''
}))

jest.mock('next/navigation', () => ({ usePathname: () => '/access/t', useRouter: () => ({ back: jest.fn(), push: jest.fn() }) }))
jest.mock('../../utils/session/passwordReset', () => ({ resetPassword: jest.fn() }))
jest.mock('../../utils/session/loginWithPassword', () => ({ loginWithPassword: jest.fn() }))
jest.mock('../../utils/session/devicePairing', () => ({
  ...jest.requireActual('../../utils/session/devicePairing'),
  pairThisDevice: (...args: unknown[]) => pairThisDevice(...args)
}))

// eslint-disable-next-line import/first
import { EmployeeAccess } from './index'

const basePreview = {
  status: 'GENERATED',
  storeName: 'Remo comidas',
  roleName: 'CAJERO',
  employeeName: 'Ana',
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  sessionMatches: false,
  sessionMismatch: true,
  methods: { session: false, password: true, emailCode: true, whatsappCode: false },
  maskedEmail: 'an***@test.co',
  maskedPhone: null,
  claimed: false,
  devicePairingRequired: false
}

describe('EmployeeAccess', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    preview = { ...basePreview }
  })

  it('con otra cuenta abierta exige verificar la identidad del empleado', () => {
    render(<EmployeeAccess token={'t'.repeat(43)} />)
    expect(screen.getByRole('note')).toHaveTextContent('otra cuenta')
    expect(screen.queryByText(/Continuar como/)).toBeNull()
    expect(screen.getByText('Enviarme un código a an***@test.co')).toBeInTheDocument()
  })

  it('muestra el estado de un QR ya utilizado sin opciones de ingreso', () => {
    preview = { ...basePreview, status: 'REDEEMED' }
    render(<EmployeeAccess token={'t'.repeat(43)} />)
    expect(screen.getByRole('alert')).toHaveTextContent('ya fue utilizado')
    expect(screen.queryByText('Ingresar con contraseña')).toBeNull()
  })

  it('flujo por correo: envía el código y canjea con el claim del dispositivo', async () => {
    startChallenge.mockResolvedValue({ claim: 'c'.repeat(43), destination: 'an***@test.co', expiresAt: new Date().toISOString() })
    redeem.mockRejectedValue(new Error('Código incorrecto. Te quedan 4 intentos.'))

    render(<EmployeeAccess token={'t'.repeat(43)} />)
    fireEvent.click(screen.getByText('Enviarme un código a an***@test.co'))
    await screen.findByText('Verificar e ingresar')

    fireEvent.change(screen.getByLabelText('Código'), { target: { value: '12a3456' } })
    fireEvent.click(screen.getByText('Verificar e ingresar'))

    expect(startChallenge).toHaveBeenCalledWith('t'.repeat(43), null, 'EMAIL')
    await waitFor(() => expect(redeem).toHaveBeenCalledWith(expect.objectContaining({ method: 'EMAIL_CODE', claim: 'c'.repeat(43), code: '123456' })))
    expect(await screen.findByRole('alert')).toHaveTextContent('Te quedan 4 intentos')
    expect(handleSession).not.toHaveBeenCalled()
  })

  it('sin correo: ofrece el código por WhatsApp al número registrado', async () => {
    preview = { ...basePreview, methods: { session: false, password: false, emailCode: false, whatsappCode: true }, maskedEmail: null, maskedPhone: '+57 ••• 4567' }
    startChallenge.mockResolvedValue({ claim: 'c'.repeat(43), destination: '+57 ••• 4567', expiresAt: new Date().toISOString(), channel: 'WHATSAPP' })

    render(<EmployeeAccess token={'t'.repeat(43)} />)
    expect(screen.queryByText(/Enviarme un código a an/)).toBeNull()
    fireEvent.click(screen.getByText('Enviarme un código por WhatsApp a +57 ••• 4567'))

    expect(await screen.findByText(/por WhatsApp/, { selector: 'p' })).toBeInTheDocument()
    expect(startChallenge).toHaveBeenCalledWith('t'.repeat(43), null, 'WHATSAPP')
  })

  describe('comercio que exige dispositivos vinculados', () => {
    afterEach(() => { window.history.replaceState(null, '', '/') })

    it('pide vincular antes de ofrecer los métodos de identidad', () => {
      preview = { ...basePreview, devicePairingRequired: true }
      render(<EmployeeAccess token={'t'.repeat(43)} />)
      expect(screen.getByRole('note')).toHaveTextContent('solo admite dispositivos vinculados')
      expect(screen.queryByText('Enviarme un código a an***@test.co')).toBeNull()
      expect(screen.getByRole('button', { name: 'Vincular y continuar' })).toBeDisabled()
    })

    it('toma el código del QR, lo quita de la URL, vincula y vuelve a consultar', async () => {
      window.history.replaceState(null, '', '/access/tok#pair=s7cgysqy')
      preview = { ...basePreview, devicePairingRequired: true }
      pairThisDevice.mockResolvedValue({ id: 'd1', name: 'Chrome en Android', idStore: 's1' })
      render(<EmployeeAccess token={'t'.repeat(43)} />)

      await waitFor(() => { expect(screen.getByLabelText('Código de vinculación')).toHaveValue('S7CGYSQY') })
      expect(window.location.hash).toBe('')
      fireEvent.click(screen.getByRole('button', { name: 'Vincular y continuar' }))
      await waitFor(() => { expect(refetch).toHaveBeenCalled() })
      expect(pairThisDevice).toHaveBeenCalledWith({ code: 'S7CGYSQY', name: undefined })
    })

    it('muestra el error del canje sin continuar', async () => {
      preview = { ...basePreview, devicePairingRequired: true }
      const { DevicePairingFailure } = jest.requireActual('../../utils/session/devicePairing')
      pairThisDevice.mockRejectedValue(new DevicePairingFailure('Código inválido o vencido.', 'INVALID_CODE'))
      render(<EmployeeAccess token={'t'.repeat(43)} />)
      fireEvent.change(screen.getByLabelText('Código de vinculación'), { target: { value: 'AAAA-BBBB' } })
      fireEvent.click(screen.getByRole('button', { name: 'Vincular y continuar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Código inválido o vencido.')
      expect(refetch).not.toHaveBeenCalled()
    })
  })
})
