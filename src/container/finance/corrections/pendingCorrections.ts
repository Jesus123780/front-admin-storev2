'use client'

import {
 type ApolloClient, gql, useQuery 
} from '@apollo/client'

/** Operación aparte de la lista: el menú solo necesita cuántas hay, no el detalle de cada una. */
const PENDING_QUERY = 'PendingSaleCorrections'
const PENDING = gql`query PendingSaleCorrections($limit: Int) { saleCorrections(open: true, limit: $limit) { id } }`
/** Tope del servidor; el contador visible ya se corta en «99+». */
const LIMIT = 200

export const pendingCorrectionsLabel = (count: number): string => count === 1 ? 'corrección pendiente' : 'correcciones pendientes'

/**
 * Correcciones sin resolver que ve el usuario: todas si autoriza, solo las suyas si no. Lo decide el servidor.
 * El menú y la pantalla comparten la caché: lo que consulta uno actualiza al otro.
 * @param options - Opciones de la consulta.
 * @param options.skip - Sin comercio o sin permiso para verlas.
 * @param options.pollMs - Cada cuánto se vuelve a consultar con la ventana visible.
 */
export function usePendingCorrections ({ skip, pollMs }: { skip: boolean, pollMs: number }): number {
  const { data } = useQuery<{ saleCorrections: Array<{ id: string }> | null }>(PENDING, {
    variables: { limit: LIMIT }, skip, fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first',
    pollInterval: pollMs, skipPollAttempt: () => document.visibilityState === 'hidden'
  })

  return skip ? 0 : data?.saleCorrections?.length ?? 0
}

/** Tras pedir, autorizar, descartar o aplicar. Si falla, el próximo sondeo lo corrige: nunca convierte en error lo que ya se hizo. */
export const refreshPendingCorrections = (client: ApolloClient<unknown>): void => {
  void Promise.resolve(client.refetchQueries({ include: 'active', onQueryUpdated: query => query.queryName === PENDING_QUERY })).catch(() => undefined)
}
