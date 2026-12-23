import {
 fireEvent, render, screen
} from '@testing-library/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

import type { Role } from '../../types'
import { InviteEmployeeModal } from './InviteEmployeeModal'

const mockInvite = jest.fn()
const mockResend = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  useEmployeeActions: () => ({ invite: mockInvite, resend: mockResend, inviting: false }),
  getDateFormatter: () => ({ formatDateTime: (value: string) => value })
}))
jest.mock('../../../../context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: jest.fn() })
}))
jest.mock('./WhatsappSenderPicker', () => ({
  WhatsappSenderPicker: ({ onChange }: { onChange: (scope: string) => void }) => <button type='button' onClick={() => onChange('USER')}>Elegir remitente</button>
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ children }: { children: ReactNode }) => <div role='dialog'>{children}</div>,
  Button: ({ children, primary, loading, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, loading?: boolean }) => <button data-loading={loading} data-primary={primary} {...props}>{children}</button>,
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
  CopyToClipboard: ({ label }: { label: string }) => <button type='button'>{label}</button>,
  Text: ({ children }: { children: ReactNode }) => <h3>{children}</h3>,
  InputHooks: () => null,
  NewSelect: () => null,
  PhoneInput: () => null,
  Icon: () => null,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  getGlobalStyle: () => '',
  isEmail: () => false
}))

it('destaca el requisito sin botón de creación y no envía la invitación', () => {
  const { container } = render(<InviteEmployeeModal roles={[]} show onClose={jest.fn()} onCreateRole={jest.fn()} />)
  expect(screen.getByText('Falta un rol')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Primero crea un rol' })).toBeInTheDocument()
  expect(container.querySelector('form')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Crear rol' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
  expect(mockInvite).not.toHaveBeenCalled()
})

it('indica a quién pedir el rol cuando no se dispone de la acción de creación', () => {
  render(<InviteEmployeeModal roles={[]} show onClose={jest.fn()} />)
  expect(screen.queryByRole('button', { name: 'Crear rol' })).toBeNull()
  expect(screen.getByText('El propietario o un administrador crea un rol')).toBeInTheDocument()
})

it('habilita el botón cuando aparecen roles asignables', () => {
  const { rerender } = render(<InviteEmployeeModal roles={[]} show onClose={jest.fn()} />)
  rerender(<InviteEmployeeModal roles={[{ idRole: 'cashier' } as Role]} show onClose={jest.fn()} />)
  expect(screen.getByRole('button', { name: 'Enviar invitación' })).toBeEnabled()
  expect(screen.queryByRole('status')).toBeNull()
})

it('permite reenviar una invitación existente aunque la lista de roles esté vacía', () => {
  render(<InviteEmployeeModal employee={{ eId: 'employee-1', status: 'INVITED' } as never} roles={[]} show onClose={jest.fn()} />)
  expect(screen.getByRole('button', { name: 'Reenviar invitación' })).toBeEnabled()
  expect(screen.queryByRole('status')).toBeNull()
})

describe('resultado del reenvío', () => {
  const delivery = { channel: 'WHATSAPP', senderType: 'USER', error: null, inviteUrl: 'https://pos.example/invitation/abc', expiresAt: '2026-12-25T00:00:00.000Z' }
  const resendWith = async (status: string) => {
    mockResend.mockResolvedValueOnce({ ...delivery, status })
    render(<InviteEmployeeModal employee={{ eId: 'employee-1', status: 'INVITED', phone: '573001112233' } as never} roles={[]} show onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Elegir remitente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar invitación' }))
    await screen.findByRole('button', { name: 'Cerrar' })
  }

  it.each([
    ['REVOKED', 'La invitación fue reemplazada o revocada mientras se enviaba. Revisa el estado del empleado.'],
    ['ACCEPTED', 'El empleado ya aceptó la invitación. No hace falta enviar otra.']
  ])('con %s muestra su aviso y no ofrece copiar el enlace', async (status, message) => {
    await resendWith(status)
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copiar enlace' })).toBeNull()
    expect(screen.queryByText('No pudimos enviar la invitación')).toBeNull()
  })

  it.each([
    ['SENT', 'Invitación enviada'],
    ['FAILED', 'No pudimos enviar la invitación']
  ])('con %s conserva el resultado y el enlace para copiar', async (status, heading) => {
    await resendWith(status)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  })
})
