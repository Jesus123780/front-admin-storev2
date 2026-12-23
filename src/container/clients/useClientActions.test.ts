import { ApolloError } from '@apollo/client'
import { act, renderHook } from '@testing-library/react'

import { messageForClientCode, messageForTransportError, useClientActions } from './useClientActions'

const mockCreate = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  CLIENT_STATE: { INACTIVE: 0, ACTIVE: 1, DELETED: -1 },
  useCreateClient: () => [(...args: unknown[]) => mockCreate(...args), { loading: false }],
  useDeleteClients: () => [jest.fn(), { loading: false }],
  useEditClient: () => [jest.fn(), { loading: false }],
  useSetClientStatus: () => [jest.fn(), { loading: false }]
}))

describe('mensajes de resultado de cliente', () => {
  it('traduce cada código estable a un mensaje comprensible', () => {
    expect(messageForClientCode({ code: 'CONFLICT' })).toMatch(/modificado por otro usuario/)
    expect(messageForClientCode({ code: 'NOT_FOUND' })).toMatch(/ya no está disponible/)
    expect(messageForClientCode({ code: 'DUPLICATE_DOCUMENT' })).toMatch(/documento/)
  })

  it('usa el mensaje del backend para historial y el genérico si no hay mensaje', () => {
    expect(messageForClientCode({ code: 'HAS_HISTORY', message: 'Tiene 3 ventas' })).toBe('Tiene 3 ventas')
    expect(messageForClientCode({ code: 'UNEXPECTED' })).toBe('No fue posible completar la operación.')
  })
})

describe('errores de transporte', () => {
  it('reconoce backend local no disponible', () => {
    const error = new ApolloError({ networkError: new Error('fetch failed') })
    expect(messageForTransportError(error)).toMatch(/servidor local/)
  })

  it('no expone el detalle técnico de errores del servidor', () => {
    const sqlError = new ApolloError({ graphQLErrors: [{ message: 'SQLITE_ERROR: near "ILIKE": syntax error' } as never] })
    expect(messageForTransportError(sqlError)).not.toMatch(/SQLITE|ILIKE|syntax/)
    expect(messageForTransportError(new Error('Boom'))).toMatch(/Inténtalo de nuevo/)
    expect(messageForTransportError('x')).toMatch(/Inténtalo de nuevo/)
  })
})

describe('alta de cliente', () => {
  const values = { clientName: 'Ana', clientLastName: '', ClientAddress: '', clientNumber: '', ccClient: '', gender: 0 } as unknown as Parameters<ReturnType<typeof useClientActions>['create']>[0]
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  const keys = () => mockCreate.mock.calls.map(([options]) => (options as { variables: { input: { createKey: string } } }).variables.input.createKey)

  it('si se perdió la respuesta, el reintento usa la misma clave; tras una respuesta, la siguiente alta es otra', async () => {
    const { result } = renderHook(() => useClientActions(jest.fn()))
    // Sin conexión: Apollo resuelve sin datos (onError del hook) o rechaza.
    mockCreate.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue({ data: { createClients: { success: true } } })
    for (const ok of [false, false, true, true]) {
      await act(async () => { expect((await result.current.create(values)).ok).toBe(ok) })
    }
    const [first, second, third, fourth] = keys()
    expect(first).toMatch(UUID)
    expect([second, third]).toEqual([first, first])
    expect(fourth).toMatch(UUID)
    expect(fourth).not.toBe(first)
  })
})
