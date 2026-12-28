import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
 fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

const navigate = jest.fn()
jest.mock('../../../utils/session/navigate', () => ({ navigateTo: (path: string) => navigate(path) }))
jest.mock('../../../utils/session/googleIdToken', () => ({
  GoogleIdTokenError: class extends Error { cancelled = false },
  loadGoogleIdentity: async () => undefined,
  requestGoogleIdToken: async () => 'google-token'
}))
jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, type = 'button', disabled, loading }: { children: React.ReactNode, onClick?: () => void, type?: 'button' | 'submit', disabled?: boolean, loading?: boolean }) =>
    <button disabled={disabled || loading} type={type} onClick={onClick}>{children}</button>,
  InputHooks: ({ title, value, onChange, type }: { title: string, value: string, type?: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) =>
    <label>{title}<input type={type ?? 'text'} value={value} onChange={onChange} /></label>,
  NewSelect: <T,>({ options, value, getOptionValue, getOptionLabel, ariaLabel, disabled, onValueChange }: {
    options: T[]
    value: string
    getOptionValue: (option: T) => string
    getOptionLabel: (option: T) => string
    ariaLabel: string
    disabled?: boolean
    onValueChange: (value: string) => void
  }) => (
    <select aria-label={ariaLabel} disabled={disabled} value={value} onChange={e => onValueChange(e.target.value)}>
      <option value=''>—</option>
      {options.map(option => <option key={getOptionValue(option)} value={getOptionValue(option)}>{getOptionLabel(option)}</option>)}
    </select>
  )
}))

// eslint-disable-next-line import/first
import {
  googleGISDoesNotSupportHost, TRANSFER_CANDIDATES, TRANSFER_STORE_OWNERSHIP, TransferOwnership
} from './TransferOwnership'

const candidates: MockedResponse = {
  request: { query: TRANSFER_CANDIDATES, variables: { search: '' } },
  result: {
    data: {
      employees: {
        data: [
          { eId: 'e-owner', name: 'Yo', email: 'yo@x.co', isOwner: true, isSelf: true, role: null },
          { eId: 'e-ana', name: 'Ana', email: 'ana@x.co', isOwner: false, isSelf: false, role: { idRole: 'r-caja', name: 'CAJA' } }
        ]
      },
      getRoles: {
        data: [
          { idRole: 'r-super', name: 'SUPERADMIN', state: 1 },
          { idRole: 'r-gerente', name: 'GERENTE', state: 1 },
          { idRole: 'r-old', name: 'VIEJO', state: 0 }
        ]
      }
    }
  }
}

const transferMock = (input: Record<string, unknown>, result: Record<string, unknown>): MockedResponse => ({
  request: { query: TRANSFER_STORE_OWNERSHIP, variables: { input } },
  result
})

const renderTransfer = (mocks: MockedResponse[]) => render(
  <MockedProvider addTypename={false} defaultOptions={{ mutate: { errorPolicy: 'all' } }} mocks={mocks}>
    <TransferOwnership storeName='Remo comidas' onCancel={jest.fn()} />
  </MockedProvider>
)

const fill = async (options: { keep?: string } = {}) => {
  const [targetSelect, keepSelect] = await screen.findAllByRole('combobox')
  await waitFor(() => expect(screen.getByRole('option', { name: /Ana/ })).toBeInTheDocument())
  fireEvent.change(targetSelect, { target: { value: 'e-ana' } })
  if (options.keep) {fireEvent.change(keepSelect, { target: { value: options.keep } })}
  fireEvent.change(screen.getByLabelText('Escribe "Remo comidas" para confirmar'), { target: { value: 'remo comidas' } })
  fireEvent.change(screen.getByLabelText('Tu contraseña (para confirmar que eres tú)'), { target: { value: 'secreta123' } })
}

beforeEach(() => jest.clearAllMocks())

describe('TransferOwnership', () => {
  it('reserva Google GIS para dominios autorizables y deja la contraseña disponible en LAN', () => {
    expect(googleGISDoesNotSupportHost('192.168.40.3')).toBe(true)
    expect(googleGISDoesNotSupportHost('pos.local')).toBe(true)
    expect(googleGISDoesNotSupportHost('pos-lan')).toBe(true)
    expect(googleGISDoesNotSupportHost('localhost')).toBe(false)
    expect(googleGISDoesNotSupportHost('pos.example.com')).toBe(false)
  })

  it('lista solo empleados que no son el dueño y roles activos que no son SUPERADMIN', async () => {
    renderTransfer([candidates])
    await waitFor(() => expect(screen.getByRole('option', { name: /Ana/ })).toBeInTheDocument())
    expect(screen.queryByRole('option', { name: /^Yo/ })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: /rol GERENTE/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /SUPERADMIN/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /VIEJO/ })).not.toBeInTheDocument()
  })

  it('no deja transferir hasta escribir el nombre exacto del comercio', async () => {
    renderTransfer([candidates])
    const [targetSelect] = await screen.findAllByRole('combobox')
    await waitFor(() => expect(screen.getByRole('option', { name: /Ana/ })).toBeInTheDocument())
    fireEvent.change(targetSelect, { target: { value: 'e-ana' } })
    fireEvent.change(screen.getByLabelText('Tu contraseña (para confirmar que eres tú)'), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText('Escribe "Remo comidas" para confirmar'), { target: { value: 'Remo' } })
    expect(screen.getByText('Transferir con mi contraseña')).toBeDisabled()
  })

  it('transfiere quedándose como gerente: envía el rol, la confirmación y la contraseña', async () => {
    renderTransfer([candidates, transferMock(
      { eId: 'e-ana', previousOwnerRole: 'r-gerente', confirmStoreName: 'remo comidas', password: 'secreta123' },
      { data: { transferStoreOwnership: { success: true, idStore: 's1', previousOwnerKeepsAccess: true, newOwner: { userId: 'u-ana', name: 'Ana', email: 'ana@x.co' } } } }
    )])
    await fill({ keep: 'r-gerente' })
    fireEvent.click(screen.getByText('Transferir con mi contraseña'))

    expect(await screen.findByRole('status')).toHaveTextContent('Ana es el nuevo propietario. Sigues en el comercio como empleado.')
  })

  it('si la contraseña es incorrecta muestra el motivo y no navega', async () => {
    renderTransfer([candidates, transferMock(
      { eId: 'e-ana', previousOwnerRole: null, confirmStoreName: 'remo comidas', password: 'secreta123' },
      { errors: [{ message: 'No pudimos confirmar tu identidad. Revisa tu contraseña o usa tu cuenta de Google.', extensions: { code: 'INVALID_CREDENTIALS' } } as never] }
    )])
    await fill()
    fireEvent.click(screen.getByText('Transferir con mi contraseña'))

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos confirmar tu identidad')
    expect(navigate).not.toHaveBeenCalled()
  })
})
