/** Códigos de autorización del servidor (authorize.ts): el mensaje del servidor es legible. */
const AUTH_CODES = new Set(['UNAUTHENTICATED', 'FORBIDDEN', 'TENANT_ACCESS_DENIED'])

const FORBIDDEN_FALLBACK = 'No tienes permiso para ver dónde están estas unidades.'
const NETWORK_MESSAGE = 'No se pudo consultar dónde están las unidades. Revisa tu conexión.'
const GENERIC_MESSAGE = 'No se pudo consultar dónde están las unidades.'

interface ApolloErrorLike {
  graphQLErrors?: ReadonlyArray<{ message?: string, extensions?: { code?: unknown } | null }> | null
  networkError?: unknown
}

/**
 * Mensaje visible del error del localizador "N en pedidos".
 * Solo un fallo de red (o sin código) se presenta como problema de conexión: un rechazo de
 * autorización o de entrada no se arregla reintentando y se muestra tal como lo explica el servidor.
 * @param error - Error de la consulta (ApolloError) o undefined.
 * @returns Mensaje a mostrar, o null sin error.
 */
export const commitmentLocatorErrorMessage = (error: ApolloErrorLike | null | undefined): string | null => {
  if (error === null || error === undefined) {return null}
  if (error.networkError !== null && error.networkError !== undefined) {return NETWORK_MESSAGE}
  const first = error.graphQLErrors?.[0]
  const code = typeof first?.extensions?.code === 'string' ? first.extensions.code : null
  if (code === null) {return NETWORK_MESSAGE}
  const serverMessage = (first?.message ?? '').trim()
  if (AUTH_CODES.has(code)) {return serverMessage === '' ? FORBIDDEN_FALLBACK : serverMessage}
  if (code === 'BAD_USER_INPUT') {return serverMessage === '' ? GENERIC_MESSAGE : serverMessage}

  return GENERIC_MESSAGE
}
