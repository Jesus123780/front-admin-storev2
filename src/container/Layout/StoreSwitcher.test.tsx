import { MockedProvider } from '@apollo/client/testing'
import {
  act, fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import {
  MY_PENDING_INVITATIONS, MY_STORES, type MyPendingInvitation
} from '../../utils/access/storeQueries'

const handleSession = jest.fn()
const navigate = jest.fn()
const fetchLinked = jest.fn()
const switchTo = jest.fn()
const completeBrokerSwitch = jest.fn()
const requestBrokerIdentity = jest.fn()

jest.mock('../../utils/session/useSetSession', () => ({ useSetSession: () => [handleSession] }))
jest.mock('npm-pkg-hook', () => ({ useSetSession: () => [handleSession], encryptSession: () => 'enc' }))
jest.mock('pkg-components', () => ({
  Icon: ({ icon }: { icon: string }) => <span data-testid={icon} />,
  StatusTag: ({ label, tone }: { label: React.ReactNode, tone: string }) => <span data-tone={tone}>{label}</span>
}))
jest.mock('../../utils/session/navigate', () => ({ navigateTo: (path: string) => navigate(path) }))
jest.mock('../../utils/session/accountLinks', () => {
  class AccountLinkRequestError extends Error {
    constructor (message: string, readonly code?: string) { super(message) }
  }
  return {
    AccountLinkRequestError,
    completeBrokerAccountSwitch: (...args: unknown[]) => completeBrokerSwitch(...args),
    fetchLinkedAccounts: () => fetchLinked(),
    switchToLinkedAccount: (userId: string, idStore: string, proof?: unknown) => switchTo(userId, idStore, proof)
  }
})
jest.mock('../../utils/session/identityBroker', () => ({ requestAccountSwitchIdentity: (...args: unknown[]) => requestBrokerIdentity(...args) }))

// eslint-disable-next-line import/first
import { StoreSwitcher } from './StoreSwitcher'

const renderSwitcher = (isOwner = false, roleName: string | null = null, invitations: MyPendingInvitation[] = [], variant: 'page' | 'header' = 'page') => render(
  <MockedProvider addTypename={false} mocks={[{
    request: { query: MY_STORES },
    result: { data: { myStores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner, roleName }] } }
  }, {
    request: { query: MY_PENDING_INVITATIONS, variables: { page: 0, max: 20 } },
    result: { data: { myPendingInvitations: { items: invitations, nextPage: null } } },
    maxUsageCount: Infinity
  }]}>
    <StoreSwitcher idStore='remo' variant={variant} />
  </MockedProvider>
)

/** Opens the switcher menu. */
const openMenu = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Comercio/ }))
  return screen.findByRole('listbox')
}

/** Picks a store of a linked account (its group is labelled with the email). */
const pickLinkedStore = async (email: string, storeName: string) => {
  await openMenu()
  const group = await screen.findByRole('group', { name: email })
  await act(async () => {
    fireEvent.click(within(group).getByRole('option', { name: new RegExp(storeName) }))
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.NEXT_PUBLIC_AUTH_BROKER_ENABLED = 'true'
})

describe('StoreSwitcher', () => {
  it.each([320, 375, 430, 768, 1024, 1440])('mantiene el menú dentro del viewport a %ipx', async width => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
    try {
      fetchLinked.mockResolvedValue([])
      renderSwitcher(false, null, [], 'header')

      const trigger = await screen.findByRole('button', { name: /Comercio/ })
      trigger.getBoundingClientRect = () => ({
        x: width - 70,
        y: 16,
        width: 60,
        height: 44,
        top: 16,
        right: width - 10,
        bottom: 60,
        left: width - 70,
        toJSON: () => ({})
      })
      fireEvent.click(trigger)

      const menu = await screen.findByRole('listbox')
      await waitFor(() => expect(menu.style.position).toBe('fixed'))
      const left = Number.parseFloat(menu.style.left)
      const menuWidth = Number.parseFloat(menu.style.width)
      expect(left).toBeGreaterThanOrEqual(12)
      expect(left + menuWidth).toBeLessThanOrEqual(width - 12)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('abre el menú hacia arriba cuando falta espacio y limita su altura', async () => {
    const originalHeight = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 280 })
    try {
      fetchLinked.mockResolvedValue([])
      renderSwitcher(false, null, [], 'header')
      const trigger = await screen.findByRole('button', { name: /Comercio/ })
      trigger.getBoundingClientRect = () => ({
        x: 40,
        y: 220,
        width: 200,
        height: 44,
        top: 220,
        right: 240,
        bottom: 264,
        left: 40,
        toJSON: () => ({})
      })
      fireEvent.click(trigger)

      const menu = await screen.findByRole('listbox')
      await waitFor(() => expect(menu.style.position).toBe('fixed'))
      expect(menu.style.top).toBe('12px')
      expect(menu.style.maxHeight).toBe('200px')
    } finally {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it('muestra el comercio activo y su rol, y se maneja con teclado', async () => {
    fetchLinked.mockResolvedValue([])
    renderSwitcher()

    const trigger = await screen.findByRole('button', { name: /Comercio/ })
    expect(trigger).toHaveTextContent('Remo comidas')
    expect(trigger).toHaveTextContent('Rol: Empleado')
    expect(within(trigger).getByText('Rol: Empleado').closest('[data-tone]')).toHaveAttribute('data-tone', 'success')
    expect(within(trigger).getByTestId('IconUser')).toBeInTheDocument()
    expect(within(trigger).queryByTestId('IconShield')).not.toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const list = await screen.findByRole('listbox')
    expect(within(list).getByText('Tu cuenta entra a Remo comidas con el rol Empleado.')).toBeInTheDocument()
    expect(within(list).queryByText(/Para entrar como propietario/)).not.toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(within(list).getByRole('option', { name: /Remo comidas/ })).toHaveAttribute('aria-selected', 'true')

    fireEvent.keyDown(list, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('identifica al invitado de una sesión temporal sin consultar comercios', () => {
    render(
      <MockedProvider addTypename={false}>
        <StoreSwitcher idStore='remo' temporaryStoreName='Remo comidas' />
      </MockedProvider>
    )

    const access = screen.getByRole('group', { name: /acceso temporal por código QR/i })
    expect(access).toHaveTextContent('Remo comidas')
    expect(access).toHaveTextContent('Invitado por QR')
    expect(within(access).getByTestId('IconUser')).toBeInTheDocument()
    expect(within(access).queryByRole('button')).not.toBeInTheDocument()
    expect(fetchLinked).not.toHaveBeenCalled()
  })

  it('identifica al propietario de la tienda activa', async () => {
    fetchLinked.mockResolvedValue([])
    renderSwitcher(true, 'SUPERADMIN')

    const trigger = await screen.findByRole('button', { name: /Comercio/ })
    expect(trigger).toHaveTextContent('SUPERADMIN')
    expect(within(trigger).getByTestId('IconShield')).toBeInTheDocument()
    expect(within(await openMenu()).getByText('Tu cuenta es propietaria de Remo comidas.')).toBeInTheDocument()
  })

  it('muestra cuántas invitaciones tiene la cuenta actual y abre la lista', async () => {
    fetchLinked.mockResolvedValue([])
    const invitation = { eId: 'emp-1', employeeName: 'Ana', roleName: 'Cajero', expiresAt: '2026-12-04' }
    renderSwitcher(true, null, [
      { ...invitation, idStore: 'store-a', storeName: 'Tienda A' },
      { ...invitation, idStore: 'store-b', storeName: 'Tienda B', roleName: 'Gerente' }
    ])

    const list = await openMenu()
    fireEvent.click(await within(list).findByRole('option', { name: 'Invitaciones pendientes 2' }))
    expect(navigate).toHaveBeenCalledWith('/account/invitations')
  })

  it('deja abrir una cuenta vinculada sin comercios para revisar sus invitaciones', async () => {
    fetchLinked.mockResolvedValue([{ userId: 'employee', email: 'empleado@example.test', stores: [] }])
    switchTo.mockResolvedValue({ user: { id: 'employee' }, token: 'jwt-employee', store: null })
    renderSwitcher()

    await pickLinkedStore('empleado@example.test', 'Abrir cuenta')

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/merchant'))
    expect(switchTo).toHaveBeenCalledWith('employee', undefined, {})
  })

  it('elegir el comercio activo solo cierra el menú', async () => {
    fetchLinked.mockResolvedValue([])
    renderSwitcher()
    await openMenu()
    fireEvent.click(screen.getByRole('option', { name: /Remo comidas/ }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(handleSession).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it.each([
    { currentOwner: false, linkedOwner: true, currentLabel: 'Rol: Cajero', linkedLabel: 'SUPERADMIN' },
    { currentOwner: true, linkedOwner: false, currentLabel: 'SUPERADMIN', linkedLabel: 'Rol: Supervisor' },
    { currentOwner: false, linkedOwner: false, currentLabel: 'Rol: Cajero', linkedLabel: 'Rol: Supervisor' }
  ])('muestra el icono de $currentLabel y $linkedLabel según cada cuenta', async ({
    currentOwner, linkedOwner, currentLabel, linkedLabel
  }) => {
    fetchLinked.mockResolvedValue([{
      userId: 'linked-account',
      email: 'vinculada@example.test',
      stores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: linkedOwner, roleName: 'Supervisor' }]
    }])
    renderSwitcher(currentOwner, 'Cajero', [], 'header')

    const list = await openMenu()
    const currentGroup = within(list).getByRole('group', { name: 'Cuenta actual' })
    const linkedGroup = await within(list).findByRole('group', { name: 'vinculada@example.test' })
    const currentOption = within(currentGroup).getByRole('option', { name: `Remo comidas ${currentLabel}` })
    const linkedOption = within(linkedGroup).getByRole('option', { name: `Remo comidas ${linkedLabel}` })

    for (const [option, owner] of [[currentOption, currentOwner], [linkedOption, linkedOwner]] as const) {
      expect(within(option).getByTestId(owner ? 'IconShield' : 'IconUser')).toBeInTheDocument()
      expect(within(option).queryByTestId(owner ? 'IconUser' : 'IconShield')).not.toBeInTheDocument()
    }
    expect(currentOption).toHaveAttribute('aria-selected', 'true')
    expect(linkedOption).toHaveAttribute('aria-selected', 'false')
  })

  it('siendo empleado muestra los comercios de la cuenta vinculada y cambia a esa cuenta', async () => {
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: true }] }])
    switchTo.mockResolvedValue({ user: { id: 'owner-acc' }, token: 'jwt-owner', store: { idStore: 'remo' } })
    renderSwitcher(false, 'Cajero')

    const trigger = await screen.findByRole('button', { name: /Comercio/ })
    expect(trigger).toHaveTextContent('Rol: Cajero')
    const list = await openMenu()
    expect(within(list).getByText('Tu cuenta entra a Remo comidas con el rol Cajero.')).toBeInTheDocument()
    expect(within(list).getByText(/Para entrar como propietario/)).toHaveTextContent('selecciona Remo comidas bajo yo@gmail.com.')
    const linkedAccount = within(list).getByRole('group', { name: 'yo@gmail.com' })
    await act(async () => {
      fireEvent.click(within(linkedAccount).getByRole('option', { name: /Remo comidas SUPERADMIN/ }))
    })

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'))
    expect(switchTo).toHaveBeenCalledWith('owner-acc', 'remo', {})
    const cookies = handleSession.mock.calls[0][0].cookies as Array<{ name: string, value: string }>
    expect(cookies).toEqual(expect.arrayContaining([{ name: 'session', value: 'jwt-owner' }, { name: 'restaurant', value: 'remo' }]))
  })

  it('si el vínculo venció muestra el error y no navega', async () => {
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'mio', storeName: 'Mi tienda', isOwner: true }] }])
    switchTo.mockRejectedValue(new Error('La cuenta no está vinculada o el vínculo venció. Vuelve a vincularla.'))
    renderSwitcher()

    await pickLinkedStore('yo@gmail.com', 'Mi tienda')

    expect(await screen.findByRole('alert')).toHaveTextContent('Vuelve a vincularla')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('sin cuentas vinculadas ofrece vincular una', async () => {
    fetchLinked.mockRejectedValue(new Error('403'))
    renderSwitcher()
    await waitFor(() => expect(fetchLinked).toHaveBeenCalled())
    await openMenu()
    fireEvent.click(screen.getByRole('option', { name: 'Vincular otra cuenta mía…' }))
    expect(navigate).toHaveBeenCalledWith('/account/links')
  })

  it('si la cuenta destino requiere confirmación, la pide y cambia con la contraseña', async () => {
    const { AccountLinkRequestError } = jest.requireMock('../../utils/session/accountLinks')
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: true }] }])
    switchTo
      .mockRejectedValueOnce(new AccountLinkRequestError('Confirma', 'STEP_UP_REQUIRED'))
      .mockResolvedValueOnce({ user: { id: 'owner-acc' }, token: 'jwt-owner', store: { idStore: 'remo' } })
    renderSwitcher()

    await pickLinkedStore('yo@gmail.com', 'Remo comidas')

    const password = await screen.findByLabelText('Contraseña de yo@gmail.com')
    expect(navigate).not.toHaveBeenCalled()
    fireEvent.change(password, { target: { value: 'secreta123' } })
    fireEvent.click(screen.getByText('Confirmar'))

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'))
    expect(switchTo).toHaveBeenLastCalledWith('owner-acc', 'remo', { password: 'secreta123' })
  })

  it('confirma la cuenta destino con el broker y completa el cambio de sesión', async () => {
    const { AccountLinkRequestError } = jest.requireMock('../../utils/session/accountLinks')
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: true }] }])
    switchTo.mockRejectedValueOnce(new AccountLinkRequestError('Confirma', 'STEP_UP_REQUIRED'))
    requestBrokerIdentity.mockResolvedValue({ transactionId: 'tx-1', assertion: 'signed-assertion' })
    completeBrokerSwitch.mockResolvedValue({ user: { id: 'owner-acc' }, token: 'jwt-owner', store: { idStore: 'remo' } })
    renderSwitcher()

    await pickLinkedStore('yo@gmail.com', 'Remo comidas')

    const google = await screen.findByText('Confirmar con Google')
    await waitFor(() => expect(google).not.toBeDisabled())
    fireEvent.click(google)

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'))
    expect(requestBrokerIdentity).toHaveBeenCalledWith('owner-acc', 'remo')
    expect(completeBrokerSwitch).toHaveBeenCalledWith('tx-1', 'signed-assertion')
  })
})
