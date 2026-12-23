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

declare module 'apollo-upload-client' {
  import type { ApolloLink, HttpOptions } from '@apollo/client'
  export function createUploadLink(options?: HttpOptions): ApolloLink
}

declare module 'express' {
  import type { IncomingMessage, Server, ServerResponse } from 'node:http'
  namespace express {
    interface Request extends IncomingMessage { query: Record<string, unknown>, url: string }
    interface Response extends ServerResponse {
      send(body: string): this
      status(code: number): this
    }
    interface Express {
      get(path: string, handler: (req: Request, res: Response) => void | Promise<void>): this
      listen(port: number, callback?: () => void): Server
    }
  }
  function express(): express.Express
  export default express
}
