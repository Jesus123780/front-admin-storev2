import type { ApolloClient, DocumentNode } from '@apollo/client'

import type { NoticePayload } from './graphql'

interface ServerError { message?: string, extensions?: { code?: unknown } }

/**
 * Ejecuta una mutación de avisos. Si el servidor contestó (también con un error GraphQL, que con
 * errorPolicy 'all' llega resuelto y sin datos) devuelve su respuesta; solo lanza cuando no hubo
 * respuesta, es decir, cuando reintentar tiene sentido.
 */
export async function mutateNotice (client: ApolloClient<object>, mutation: DocumentNode, variables: Record<string, unknown>): Promise<NoticePayload> {
  let errors: readonly ServerError[] | undefined
  try {
    const result = await client.mutate<Record<string, NoticePayload | null>>({ mutation, variables })
    const payload = result.data && Object.values(result.data).find(value => typeof value?.success === 'boolean')
    if (payload) { return payload }
    errors = result.errors
  } catch (cause) {
    errors = (cause as { graphQLErrors?: readonly ServerError[] } | null)?.graphQLErrors
  }
  const error = errors?.[0]
  if (!error) { throw new Error('Verifica la conexión e intenta nuevamente.') }

  return { success: false, message: error.message ?? 'Intenta nuevamente.', code: typeof error.extensions?.code === 'string' ? error.extensions.code : null }
}
