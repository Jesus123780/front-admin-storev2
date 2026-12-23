/** Error GraphQL con respuesta del servidor (sin fallo de red): el servidor contestó, así que el resultado es definitivo. */
export const isServerAnswer = (error: unknown): error is { message: string } => {
  if (typeof error !== 'object' || error === null) {return false}
  const { graphQLErrors, networkError } = error as { graphQLErrors?: unknown[], networkError?: unknown }
  return Array.isArray(graphQLErrors) && graphQLErrors.length > 0 && !networkError
}
