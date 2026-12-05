import { ApolloError } from '@apollo/client'

import { messageForClientCode, messageForTransportError } from './useClientActions'

jest.mock('npm-pkg-hook', () => ({
  CLIENT_STATE: { INACTIVE: 0, ACTIVE: 1, DELETED: -1 },
  useCreateClient: () => [jest.fn(), { loading: false }],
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
