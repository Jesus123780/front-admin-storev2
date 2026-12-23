import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { Invitation, MESSAGES } from './index'

const refetch = jest.fn(async (): Promise<unknown> => undefined)
let previewState: { preview: unknown, loading: boolean, error: unknown } = { preview: null, loading: false, error: null }

jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ formatLongDate: () => '' }),
  useInvitationPreview: () => ({ ...previewState, refetch }),
  useAcceptInvitation: () => ({ accept: jest.fn(), loading: false })
}))
jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled }: { children: React.ReactNode, onClick?: () => void, disabled?: boolean }) => <button disabled={disabled} type='button' onClick={onClick}>{children}</button>,
  InputHooks: () => null,
  Loading: () => null
}))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href, className }: { children: React.ReactNode, href: string, className?: string }) => <a className={className} href={href}>{children}</a> }))
jest.mock('@/components/AuthBackButton', () => ({ AuthBackButton: ({ fallbackHref }: { fallbackHref?: string }) => <button data-fallback={fallbackHref} type='button'>Volver</button> }))
jest.mock('@/components/SecurityNote', () => ({ SecurityNote: () => null }))
jest.mock('../../utils/session/useSetSession', () => ({ useSetSession: () => [jest.fn()] }))

const invalidError = { graphQLErrors: [{ message: 'La invitación no es válida.', extensions: { code: 'INVITATION_INVALID' } }] }
const preview = (status: string) => ({ storeName: 'Tienda', roleName: 'Cajero', employeeName: 'Ana', email: 'an•••@x.co', expiresAt: '2026-01-01', status, accountExists: false, sessionMatches: false })

const clearCookies = () => { document.cookie = 'merchant=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' }

describe('Invitation · estados bloqueados', () => {
  beforeEach(() => { jest.clearAllMocks(); clearCookies() })

  it('vencida sin sesión: explica, indica qué hacer y lleva a iniciar sesión', () => {
    previewState = { preview: preview('EXPIRED'), loading: false, error: null }
    render(<Invitation token='t' />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(MESSAGES.EXPIRED.title)
    expect(screen.getByText(MESSAGES.EXPIRED.next)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a iniciar sesión' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveAttribute('data-fallback', '/login')
  })

  it('con sesión abierta: la salida es el inicio, no el formulario de ingreso', () => {
    document.cookie = 'merchant=store-1; path=/'
    previewState = { preview: preview('EXPIRED'), loading: false, error: null }
    render(<Invitation token='t' />)
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/dashboard')
    expect(screen.queryByRole('link', { name: 'Ir a iniciar sesión' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveAttribute('data-fallback', '/dashboard')
  })

  it('token rechazado por el servidor → enlace no válido, sin reintento', () => {
    previewState = { preview: null, loading: false, error: invalidError }
    render(<Invitation token='t' />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(MESSAGES.INVALID.title)
    expect(screen.queryByRole('button', { name: 'Intentar de nuevo' })).toBeNull()
  })

  it('servidor inaccesible → no culpa al enlace y permite reintentar', async () => {
    previewState = { preview: null, loading: false, error: new Error('Failed to fetch') }
    render(<Invitation token='t' />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(MESSAGES.UNREACHABLE.title)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' })) })
    expect(refetch).toHaveBeenCalled()
  })

  it('reintento: se deshabilita mientras dura y no acepta clics repetidos', async () => {
    let resolve: () => void = () => undefined
    refetch.mockImplementation(async () => await new Promise<void>((r) => { resolve = r }))
    previewState = { preview: null, loading: false, error: new Error('Failed to fetch') }
    render(<Invitation token='t' />)
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }))
    const busy = screen.getByRole('button', { name: 'Revisando…' })
    expect(busy).toBeDisabled()
    fireEvent.click(busy)
    expect(refetch).toHaveBeenCalledTimes(1)
    await act(async () => { resolve() })
    expect(screen.getByRole('button', { name: 'Intentar de nuevo' })).toBeEnabled()
  })

  it('reintento con la red aún caída: el rechazo no rompe y vuelve a permitir reintentar', async () => {
    let reject: (e: Error) => void = () => undefined
    refetch.mockImplementation(async () => await new Promise<void>((_r, j) => { reject = j }))
    previewState = { preview: null, loading: false, error: new Error('Failed to fetch') }
    render(<Invitation token='t' />)
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }))
    expect(screen.getByRole('button', { name: 'Revisando…' })).toBeDisabled()
    await act(async () => { reject(new Error('Failed to fetch')) })
    expect(screen.getByRole('button', { name: 'Intentar de nuevo' })).toBeEnabled()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(MESSAGES.UNREACHABLE.title)
  })

  it('ya utilizada', () => {
    previewState = { preview: preview('ACCEPTED'), loading: false, error: null }
    render(<Invitation token='t' />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(MESSAGES.ACCEPTED.title)
  })

  it('válida: muestra el formulario, no un estado bloqueado', () => {
    previewState = { preview: preview('SENT'), loading: false, error: null }
    render(<Invitation token='t' />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Únete a Tienda')
  })
})
