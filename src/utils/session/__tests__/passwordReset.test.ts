import { errorMessage, TOO_MANY_ATTEMPTS } from '../passwordReset'

jest.mock('npm-pkg-hook', () => ({ fetchJson: jest.fn() }))
jest.mock('../../network/backendUrl', () => ({ backendBaseUrl: () => 'http://localhost' }))

const GENERIC = 'No pudimos procesar la solicitud. Inténtalo de nuevo.'

describe('errorMessage', () => {
  it('429 → mensaje de demasiados intentos aunque el cuerpo traiga otro texto', () => {
    expect(errorMessage({ response: { status: 429 }, data: { message: 'Too Many Requests' } })).toBe(TOO_MANY_ATTEMPTS)
  })

  it('usa error y, si falta, message del servidor', () => {
    expect(errorMessage({ response: { status: 400 }, data: { error: 'Correo inválido', message: 'otro' } })).toBe('Correo inválido')
    expect(errorMessage({ response: { status: 400 }, data: { message: 'Solicitud inválida' } })).toBe('Solicitud inválida')
  })

  it('sin respuesta del servidor (red) no muestra el texto técnico', () => {
    expect(errorMessage({ response: {}, data: { message: 'Failed to fetch' } })).toBe(GENERIC)
    expect(errorMessage(undefined)).toBe(GENERIC)
  })

  it('respuesta del servidor sin texto → genérico', () => {
    expect(errorMessage({ response: { status: 500 }, data: {} })).toBe(GENERIC)
  })
})
