/**
 * Firmas mínimas de dependencias que no publican tipos o cuya versión de `@types` no coincide con la
 * instalada. Declara solo lo que el proyecto usa.
 */
declare module 'jsonwebtoken' {
  export interface JwtPayload {
    [key: string]: unknown
    iss?: string
    sub?: string
    aud?: string | string[]
    exp?: number
    nbf?: number
    iat?: number
    jti?: string
  }
  /** Lee el contenido sin verificar la firma: nunca sirve para autorizar. */
  export function decode(token: string): JwtPayload | string | null
  const jwt: { decode: typeof decode }
  export default jwt
}

