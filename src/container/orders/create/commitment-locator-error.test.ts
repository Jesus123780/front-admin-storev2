import { commitmentLocatorErrorMessage } from './commitment-locator-error'

const gql = (code: string | undefined, message: string) => ({
  graphQLErrors: [{ message, extensions: code === undefined ? {} : { code } }],
  networkError: null
})

describe('commitmentLocatorErrorMessage', () => {
  it('sin error no hay mensaje', () => {
    expect(commitmentLocatorErrorMessage(undefined)).toBeNull()
  })

  it('FORBIDDEN muestra el mensaje del servidor', () => {
    expect(commitmentLocatorErrorMessage(gql('FORBIDDEN', 'Operación no permitida.'))).toBe('Operación no permitida.')
  })

  it('FORBIDDEN sin mensaje cae al texto de permiso', () => {
    expect(commitmentLocatorErrorMessage(gql('FORBIDDEN', ''))).toBe('No tienes permiso para ver dónde están estas unidades.')
  })

  it('sesión temporal no se presenta como problema de red', () => {
    expect(commitmentLocatorErrorMessage(gql('FORBIDDEN', 'No disponible en una sesión temporal.'))).toBe('No disponible en una sesión temporal.')
    expect(commitmentLocatorErrorMessage(gql('TENANT_ACCESS_DENIED', 'Esta sesión temporal solo es válida en su comercio.')))
      .toBe('Esta sesión temporal solo es válida en su comercio.')
  })

  it('BAD_USER_INPUT muestra el mensaje del servidor', () => {
    expect(commitmentLocatorErrorMessage(gql('BAD_USER_INPUT', 'Producto no válido.'))).toBe('Producto no válido.')
  })

  it('networkError o error sin código: revisa tu conexión', () => {
    expect(commitmentLocatorErrorMessage({ graphQLErrors: [], networkError: new Error('Failed to fetch') }))
      .toBe('No se pudo consultar dónde están las unidades. Revisa tu conexión.')
    expect(commitmentLocatorErrorMessage({ ...gql('BAD_USER_INPUT', 'parcial'), networkError: new Error('reset') }))
      .toBe('No se pudo consultar dónde están las unidades. Revisa tu conexión.')
    expect(commitmentLocatorErrorMessage(gql(undefined, 'boom'))).toBe('No se pudo consultar dónde están las unidades. Revisa tu conexión.')
  })

  it('otro código del servidor: genérico sin culpar a la red', () => {
    expect(commitmentLocatorErrorMessage(gql('INTERNAL_SERVER_ERROR', 'x'))).toBe('No se pudo consultar dónde están las unidades.')
  })
})
