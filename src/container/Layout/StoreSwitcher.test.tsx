import { MockedProvider } from '@apollo/client/testing'
import {
 fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import { MY_STORES } from '../../utils/access/storeQueries'

const handleSession = jest.fn()
const navigate = jest.fn()
const fetchLinked = jest.fn()
const switchTo = jest.fn()

jest.mock('npm-pkg-hook', () => ({ useSetSession: () => [handleSession], encryptSession: () => 'enc' }))
jest.mock('../../utils/session/navigate', () => ({ navigateTo: (path: string) => navigate(path) }))
jest.mock('../../utils/session/accountLinks', () => ({
  fetchLinkedAccounts: () => fetchLinked(),
  switchToLinkedAccount: (userId: string, idStore: string) => switchTo(userId, idStore)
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

beforeEach(() => jest.clearAllMocks())

describe('StoreSwitcher', () => {
  it('siendo empleado muestra los comercios de la cuenta vinculada y cambia a esa cuenta', async () => {
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'remo', storeName: 'Remo comidas', isOwner: true }] }])
    switchTo.mockResolvedValue({ user: { id: 'owner-acc' }, token: 'jwt-owner', store: { idStore: 'remo' } })
    renderSwitcher()

    const select = await screen.findByLabelText('Comercio')
    await waitFor(() => expect(screen.getByRole('group', { name: 'yo@gmail.com' })).toBeInTheDocument())

    fireEvent.change(select, { target: { value: 'account|owner-acc|remo' } })

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'))
    expect(switchTo).toHaveBeenCalledWith('owner-acc', 'remo')
    const cookies = handleSession.mock.calls[0][0].cookies as Array<{ name: string, value: string }>
    expect(cookies).toEqual(expect.arrayContaining([{ name: 'session', value: 'jwt-owner' }, { name: 'restaurant', value: 'remo' }]))
  })

  it('si el vínculo venció muestra el error y no navega', async () => {
    fetchLinked.mockResolvedValue([{ userId: 'owner-acc', name: 'Yo', email: 'yo@gmail.com', stores: [{ idStore: 'mio', storeName: 'Mi tienda', isOwner: true }] }])
    switchTo.mockRejectedValue(new Error('La cuenta no está vinculada o el vínculo venció. Vuelve a vincularla.'))
    renderSwitcher()

    const select = await screen.findByLabelText('Comercio')
    await waitFor(() => expect(screen.getByRole('group', { name: 'yo@gmail.com' })).toBeInTheDocument())
    fireEvent.change(select, { target: { value: 'account|owner-acc|mio' } })

    expect(await screen.findByRole('alert')).toHaveTextContent('Vuelve a vincularla')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('sin cuentas vinculadas ofrece vincular una', async () => {
    fetchLinked.mockRejectedValue(new Error('403'))
    renderSwitcher()
    const select = await screen.findByLabelText('Comercio')
    fireEvent.change(select, { target: { value: 'action|links' } })
    expect(navigate).toHaveBeenCalledWith('/account/links')
    expect(screen.getByText('Vincular otra cuenta mía…')).toBeInTheDocument()
  })
})
