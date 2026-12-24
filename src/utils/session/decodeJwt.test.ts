import { decodeJwt } from './decodeJwt'

const part = (value: unknown): string => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')
const HEADER = part({ alg: 'HS256', typ: 'JWT' })
const token = (payload: unknown, header = HEADER): string => `${header}.${part(payload)}.c2ln`

describe('decodeJwt', () => {
  it.each([
    ['tildes, eñes y símbolos', { name: 'Peña Núñez €', exp: 5 }],
    ['emojis', { name: '😀' }],
    ['caracteres propios de base64url', { value: '>>>???~~~ÿÿÿ' }],
    ['objeto vacío', {}]
  ])('lee %s', (_name, claims) => {
    expect(decodeJwt(token(claims))).toEqual(claims)
  })

  it('lee cualquier longitud de contenido (relleno de base64 ausente)', () => {
    for (let length = 0; length < 8; length++) {
      const claims = { a: 'x'.repeat(length) }
      expect(decodeJwt(token(claims))).toEqual(claims)
    }
  })

  it('acepta un token sin firma, como antes: solo se lee', () => {
    expect(decodeJwt(`${HEADER}.${part({ a: 1 })}.`)).toEqual({ a: 1 })
  })

  it.each([
    ['null', null], ['undefined', undefined], ['un número', 5], ['vacío', ''], ['texto', 'abc'],
    ['dos partes', `${HEADER}.${part({ a: 1 })}`],
    ['cuatro partes', `${token({ a: 1 })}.x`],
    ['espacios', ` ${token({ a: 1 })}`],
    ['salto de línea final', `${token({ a: 1 })}\n`],
    ['contenido vacío', `${HEADER}..c2ln`],
    ['encabezado inválido', `abc.${part({ a: 1 })}.c2ln`],
    ['contenido que no es JSON', token('hola')],
    ['contenido que no es un objeto', token([1])],
    ['contenido null', token('null')]
  ])('devuelve null y no lanza: %s', (_name, value) => {
    expect(decodeJwt(value)).toBeNull()
  })
})
