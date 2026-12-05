import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
 fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import {
  ACCEPT_MY_INVITATION, MY_PENDING_INVITATIONS, MY_STORES
} from '../../utils/access/storeQueries'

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

const listMock = (items: unknown[], page = 0, nextPage: number | null = null): MockedResponse => ({
  request: { query: MY_PENDING_INVITATIONS, variables: { page, max: 20 } },
  result: { data: { myPendingInvitations: { items, nextPage } } }
})

const assign = jest.fn()
jest.mock('../../utils/session/navigate', () => ({ navigateTo: (path: string) => assign(path) }))

beforeEach(() => jest.clearAllMocks())

const renderEntry = (mocks: MockedResponse[], manage = false) => render(
  <MockedProvider addTypename={false} mocks={mocks}>
    <MerchantEntry manage={manage} userToken={{}} />
  </MockedProvider>
)

describe('MerchantEntry (/merchant)', () => {
  it('sin invitaciones muestra directamente la creación del comercio', async () => {
    renderEntry([listMock([])])
    expect(await screen.findByText('onboarding-crear-comercio')).toBeInTheDocument()
  })

  it('si la consulta falla (backend antiguo) no bloquea la creación del comercio', async () => {
    renderEntry([{ request: { query: MY_PENDING_INVITATIONS, variables: { page: 0, max: 20 } }, error: new Error('Network') }])
    expect(await screen.findByText('onboarding-crear-comercio')).toBeInTheDocument()
  })

  it('con invitaciones deja elegir: unirse al comercio o crear el propio', async () => {
    renderEntry([listMock([invitation])])
    expect(await screen.findByText('Remo comidas')).toBeInTheDocument()
    expect(screen.getByText(/Rol: CAJERO/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('Crear mi propio comercio'))
    expect(await screen.findByText('onboarding-crear-comercio')).toBeInTheDocument()
  })

  it('permite avanzar cuando la página contiene solo filas de índice obsoletas', async () => {
    renderEntry([listMock([], 0, 1), listMock([invitation], 1)])
    expect(await screen.findByText(/Continúa a la siguiente página/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Cargar más invitaciones'))
    expect(await screen.findByText('Remo comidas')).toBeInTheDocument()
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

describe('Invitaciones dentro de un comercio', () => {
  it('acepta una invitación y mantiene las otras en pantalla sin cambiar de comercio', async () => {
    const other = { ...invitation, idStore: 'store-b', storeName: 'Tienda Norte', roleName: 'GERENTE' }
    renderEntry([
      listMock([invitation, other]),
      {
        request: { query: ACCEPT_MY_INVITATION, variables: { idStore: 'store-a', eId: 'emp-1' } },
        result: { data: { acceptMyInvitation: { success: true, idStore: 'store-a', storeName: 'Remo comidas' } } }
      },
      { request: { query: MY_STORES }, result: { data: { myStores: [] } } },
      listMock([other])
    ], true)

    const list = await screen.findByRole('list', { name: 'Invitaciones pendientes' })
    const [first, second] = within(list).getAllByRole('listitem')
    expect(first).toHaveTextContent(/Remo comidasRol: CAJERO · Vence/)
    expect(second).toHaveTextContent(/Tienda NorteRol: GERENTE · Vence/)
    fireEvent.click(within(first).getByRole('button', { name: 'Unirme' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Ya tienes acceso a Remo comidas.')
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1))
    expect(within(list).getByText('Tienda Norte')).toBeInTheDocument()
    expect(handleSession).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('distingue una lista vacía de una consulta fallida', async () => {
    const empty = renderEntry([listMock([])], true)
    expect(await screen.findByText(/^No tienes invitaciones pendientes\./)).toBeInTheDocument()
    empty.unmount()

    renderEntry([{ request: { query: MY_PENDING_INVITATIONS, variables: { page: 0, max: 20 } }, error: new Error('Network') }], true)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar tus invitaciones.')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  })
})
