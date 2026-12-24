/** Claims of a token. They are read, not trusted: see {@link decodeJwt}. */
export type JwtClaims = Record<string, unknown> & { exp?: number, sub?: string }

const JWT_PATTERN = /^[\w-]+\.[\w-]+\.[\w-]*$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** base64url → JSON. Decodes UTF-8: `atob` alone breaks accents in names. */
const parsePart = (part: string): unknown => {
  const binary = globalThis.atob(part.replaceAll('-', '+').replaceAll('_', '/'))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0))))
}

/**
 * Reads the claims of a JWT WITHOUT verifying its signature: only for display and for knowing when
 * it expires. Permissions are decided by the backend, which does verify it.
 * Works in the browser, on plain HTTP and on the server.
 * @param token - Token.
 * @returns Claims, or `null` when it is not a JWT with an object inside.
 */
export const decodeJwt = (token: unknown): JwtClaims | null => {
  if (typeof token !== 'string' || !JWT_PATTERN.test(token)) {return null}
  try {
    const [header, payload] = token.split('.').map((part, index) => (index < 2 ? parsePart(part) : null))
    return isRecord(header) && isRecord(payload) ? payload : null
  } catch {
    return null
  }
}
