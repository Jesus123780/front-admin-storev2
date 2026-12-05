import { render, screen } from '@testing-library/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

import type { Role } from '../../types'
import { InviteEmployeeModal } from './InviteEmployeeModal'

const mockInvite = jest.fn()
const mockResend = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  useEmployeeActions: () => ({ invite: mockInvite, resend: mockResend, inviting: false })
}))
jest.mock('../../../../context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: jest.fn() })
}))
jest.mock('./WhatsappSenderPicker', () => ({ WhatsappSenderPicker: () => null }))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ children }: { children: ReactNode }) => <div role='dialog'>{children}</div>,
  Button: ({ children, primary, loading, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, loading?: boolean }) => <button data-loading={loading} data-primary={primary} {...props}>{children}</button>,
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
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
