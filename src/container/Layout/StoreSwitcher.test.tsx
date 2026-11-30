import { MockedProvider } from '@apollo/client/testing'
import {
  fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import { MY_STORES } from '../../utils/access/storeQueries'

const handleSession = jest.fn()
const navigate = jest.fn()
const fetchLinked = jest.fn()
const switchTo = jest.fn()

jest.mock('../../utils/session/useSetSession', () => ({ useSetSession: () => [handleSession] }))
jest.mock('npm-pkg-hook', () => ({ useSetSession: () => [handleSession], encryptSession: () => 'enc' }))
jest.mock('../../utils/session/navigate', () => ({ navigateTo: (path: string) => navigate(path) }))
const requestIdToken = jest.fn()
jest.mock('../../utils/session/accountLinks', () => {
  class AccountLinkRequestError extends Error {
    constructor (message: string, readonly code?: string) { super(message) }
  }
  return {
    AccountLinkRequestError,
    fetchLinkedAccounts: () => fetchLinked(),
    switchToLinkedAccount: (userId: string, idStore: string, proof?: unknown) => switchTo(userId, idStore, proof)
  }
})
jest.mock('../../utils/session/googleIdToken', () => ({
  GoogleIdTokenError: class extends Error { cancelled = false },
  loadGoogleIdentity: async () => undefined,
  requestGoogleIdToken: () => requestIdToken()
}))

// eslint-disable-next-line import/first
import { StoreSwitcher } from './StoreSwitcher'

const storesMock = {
  request: { query: MY_STORES },
  result: { data: { myStores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: false }] } }
}

const renderSwitcher = () => render(
  <MockedProvider addTypename={false} mocks={[storesMock]}>
    <StoreSwitcher idStore='remo' />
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
  fireEvent.click(within(group).getByRole('option', { name: new RegExp(storeName) }))
}

beforeEach(() => jest.clearAllMocks())

describe('StoreSwitcher', () => {
  it('muestra el comercio activo y su rol, y se maneja con teclado', async () => {
    fetchLinked.mockResolvedValue([])
    renderSwitcher()

    const trigger = await screen.findByRole('button', { name: /Comercio/ })
    expect(trigger).toHaveTextContent('Remo comidas')
    expect(trigger).toHaveTextContent('Empleado')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const list = await screen.findByRole('listbox')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(within(list).getByRole('option', { name: /Remo comidas/ })).toHaveAttribute('aria-selected', 'true')

    fireEvent.keyDown(list, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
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

  it('siendo empleado muestra los comercios de la cuenta vinculada y cambia a esa cuenta', async () => {
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: true }] }])
    switchTo.mockResolvedValue({ user: { id: 'owner-acc' }, token: 'jwt-owner', store: { idStore: 'remo' } })
    renderSwitcher()

    await pickLinkedStore('yo@gmail.com', 'Remo comidas')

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

  it('confirmar con Google envía el ID token de la cuenta destino', async () => {
    const { AccountLinkRequestError } = jest.requireMock('../../utils/session/accountLinks')
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: true }] }])
    switchTo
      .mockRejectedValueOnce(new AccountLinkRequestError('Confirma', 'STEP_UP_REQUIRED'))
      .mockResolvedValueOnce({ user: { id: 'owner-acc' }, token: 'jwt-owner', store: { idStore: 'remo' } })
    requestIdToken.mockResolvedValue('google-id-token')
    renderSwitcher()

    await pickLinkedStore('yo@gmail.com', 'Remo comidas')

    const google = await screen.findByText('Confirmar con Google')
    await waitFor(() => expect(google).not.toBeDisabled())
    fireEvent.click(google)

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'))
    expect(switchTo).toHaveBeenLastCalledWith('owner-acc', 'remo', { idToken: 'google-id-token' })
  })
})
