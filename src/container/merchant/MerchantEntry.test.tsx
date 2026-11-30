import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
 fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import { ACCEPT_MY_INVITATION, MY_PENDING_INVITATIONS } from '../../utils/access/storeQueries'

const handleSession = jest.fn()

jest.mock('../../utils/session/useSetSession', () => ({ useSetSession: () => [handleSession] }))
jest.mock('npm-pkg-hook', () => ({
  useSetSession: () => [handleSession],
  getDateFormatter: () => ({ formatDate: (value?: string | null) => String(value ?? '') })
}))

jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled, loading }: { children: React.ReactNode, onClick?: () => void, disabled?: boolean, loading?: boolean }) =>
    <button disabled={disabled || loading} type='button' onClick={onClick}>{children}</button>,
  Loading: () => <span>cargando</span>
}))

jest.mock('./index', () => ({ Restaurant: () => <div>onboarding-crear-comercio</div> }))

// eslint-disable-next-line import/first
import { MerchantEntry } from './MerchantEntry'

const invitation = {
  __typename: 'MyPendingInvitation',
  idStore: 'store-a',
  eId: 'emp-1',
  storeName: 'Remo comidas',
  roleName: 'CAJERO',
  employeeName: 'Ana',
  expiresAt: new Date(Date.now() + 86_400_000).toISOString()
}

const listMock = (items: unknown[]): MockedResponse => ({
  request: { query: MY_PENDING_INVITATIONS },
  result: { data: { myPendingInvitations: items } }
})

const assign = jest.fn()
jest.mock('../../utils/session/navigate', () => ({ navigateTo: (path: string) => assign(path) }))

beforeEach(() => jest.clearAllMocks())

const renderEntry = (mocks: MockedResponse[]) => render(
  <MockedProvider addTypename={false} mocks={mocks}>
    <MerchantEntry userToken={{}} />
  </MockedProvider>
)

describe('MerchantEntry (/merchant)', () => {
  it('sin invitaciones muestra directamente la creación del comercio', async () => {
    renderEntry([listMock([])])
    expect(await screen.findByText('onboarding-crear-comercio')).toBeInTheDocument()
  })

  it('si la consulta falla (backend antiguo) no bloquea la creación del comercio', async () => {
    renderEntry([{ request: { query: MY_PENDING_INVITATIONS }, error: new Error('Network') }])
    expect(await screen.findByText('onboarding-crear-comercio')).toBeInTheDocument()
  })

  it('con invitaciones deja elegir: unirse al comercio o crear el propio', async () => {
    renderEntry([listMock([invitation])])
    expect(await screen.findByText('Remo comidas')).toBeInTheDocument()
    expect(screen.getByText(/Rol: CAJERO/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('Crear mi propio comercio'))
    expect(await screen.findByText('onboarding-crear-comercio')).toBeInTheDocument()
  })

  it('al unirse acepta con la sesión, fija el comercio y entra al dashboard', async () => {
    renderEntry([
      listMock([invitation]),
      {
        request: { query: ACCEPT_MY_INVITATION, variables: { idStore: 'store-a', eId: 'emp-1' } },
        result: { data: { acceptMyInvitation: { success: true, idStore: 'store-a', storeName: 'Remo comidas' } } }
      }
    ])

    fireEvent.click(await screen.findByText('Unirme'))

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/dashboard'))
    expect(handleSession).toHaveBeenCalledWith({
      cookies: [{ name: 'restaurant', value: 'store-a' }, { name: 'merchant', value: 'store-a' }]
    })
  })

  it('si la invitación venció muestra el motivo y recarga la lista', async () => {
    renderEntry([
      listMock([invitation]),
      {
        request: { query: ACCEPT_MY_INVITATION, variables: { idStore: 'store-a', eId: 'emp-1' } },
        result: { errors: [{ message: 'La invitación venció.', extensions: { code: 'INVITATION_EXPIRED' } } as never] }
      },
      listMock([])
    ])

    fireEvent.click(await screen.findByText('Unirme'))

    expect(await screen.findByText('onboarding-crear-comercio')).toBeInTheDocument()
    expect(assign).not.toHaveBeenCalled()
  })
})
