'use client'

import {
  ApolloError, gql, useApolloClient, useMutation, useQuery
} from '@apollo/client'
import { FINANCIAL_QUERY_NAMES } from 'npm-pkg-hook'
import {
  useCallback, useEffect, useState
} from 'react'

import type {
  CatalogExtra, CorrectionDraftInput, CorrectionPreview, CorrectionSale, SaleCorrection
} from './types'

const QUOTE = gql`
  fragment SaleCorrectionQuoteFields on SaleCorrectionQuote {
    kind saleReference soldAt registerName drawerName changes originalSessionStatus settlement
    before { methodName paymentKind netMinor taxMinor discountMinor settledMinor lines { name quantity free extras amountMinor } }
    after { methodName paymentKind netMinor taxMinor discountMinor settledMinor lines { name quantity free extras amountMinor } }
    differenceMinor cashDeltaMinor customerDeltaMinor inventory { name delta } profitDeltaMinor
    fiscal { code message } roundingOptions { lowerMinor upperMinor } warnings { code message } blockers { code message }
  }
`
const CORRECTION = gql`
  fragment SaleCorrectionFields on SaleCorrection {
    id saleReference kind status quoteHash reasonCode reason requestedByName requestedAt approvedByName approvedAt approvalExpiresAt
    rejectedByName rejectedAt rejectReason appliedByName appliedAt resultReference mine expired
    quote { ...SaleCorrectionQuoteFields }
  }
  ${QUOTE}
`
const SALE = gql`
  query SaleForCorrection($saleReference: String!) {
    saleForCorrection(saleReference: $saleReference) {
      saleReference soldAt netMinor discountMinor discountType discountValue
      lines { lineId productId name quantity free unitPrice extras { extraId name quantity unitPrice } }
      paymentMethodId paymentMethodName paymentKind settledMinor registerName sessionId sessionStatus sessionMine
      ownSessions { id registerName }
      methods { payId name kind rejection }
      open { ...SaleCorrectionFields }
      versions { ...SaleCorrectionFields }
    }
  }
  ${CORRECTION}
`
const PREVIEW = gql`
  query QuoteSaleCorrection($input: SaleCorrectionQuoteInput!) {
    quoteSaleCorrection(input: $input) { hash quote { ...SaleCorrectionQuoteFields } }
  }
  ${QUOTE}
`
const LIST = gql`
  query SaleCorrections($open: Boolean!, $limit: Int) { saleCorrections(open: $open, limit: $limit) { ...SaleCorrectionFields } }
  ${CORRECTION}
`
const REQUEST = gql`mutation RequestSaleCorrection($input: RequestSaleCorrectionInput!) { requestSaleCorrection(input: $input) { ...SaleCorrectionFields } } ${CORRECTION}`
const APPROVE = gql`mutation ApproveSaleCorrection($input: ApproveSaleCorrectionInput!) { approveSaleCorrection(input: $input) { ...SaleCorrectionFields } } ${CORRECTION}`
const REJECT = gql`mutation RejectSaleCorrection($id: ID!, $reason: String!) { rejectSaleCorrection(id: $id, reason: $reason) { ...SaleCorrectionFields } } ${CORRECTION}`
const APPLY = gql`mutation ApplySaleCorrection($id: ID!, $moneyConfirmed: Boolean!) { applySaleCorrection(id: $id, moneyConfirmed: $moneyConfirmed) { ...SaleCorrectionFields } } ${CORRECTION}`
const EXTRAS = gql`query CorrectionProductExtras($pId: ID) { ExtProductFoodsAll(pId: $pId) { exPid extraName extraPrice } }`

/** Cada cuánto se pregunta si el propietario ya autorizó desde su equipo. */
const WAITING_POLL_MS = 5000
const PENDING_POLL_MS = 15_000
const QUOTE_DELAY_MS = 600
const QUOTE_RETRY_MS = 1500
const wasReplaced = (error: unknown): boolean => error instanceof ApolloError && error.graphQLErrors.some(({ extensions }) => extensions?.code === 'CORRECTION_PREVIEW_REPLACED')
const fresh = { fetchPolicy: 'network-only', nextFetchPolicy: 'network-only', notifyOnNetworkStatusChange: true } as const
export const errorText = (error: unknown): string => error instanceof Error && error.message ? error.message : 'No se pudo conectar con el servidor. Inténtalo de nuevo.'

export function useSaleForCorrection (saleReference: string, enabled: boolean) {
  const query = useQuery<{ saleForCorrection: CorrectionSale }>(SALE, { ...fresh, variables: { saleReference }, skip: !enabled || saleReference === '' })
  const sale = query.data?.saleForCorrection ?? null
  const waiting = Boolean(sale?.open)
  const { startPolling, stopPolling } = query
  useEffect(() => {
    if (!waiting) {return undefined}
    startPolling(WAITING_POLL_MS)
    return () => { stopPolling() }
  }, [waiting, startPolling, stopPolling])

  return { sale: sale?.saleReference === saleReference ? sale : null, loading: query.loading, error: query.error, refetch: query.refetch }
}

export function useSaleCorrections (open: boolean) {
  const query = useQuery<{ saleCorrections: SaleCorrection[] }>(LIST, {
    ...fresh, variables: { open, limit: 100 },
    // El propietario deja «Pendientes» abierto: las solicitudes llegan solas.
    pollInterval: open ? PENDING_POLL_MS : 0
  })

  return { corrections: query.data?.saleCorrections ?? [], loading: query.loading, error: query.error, refetch: query.refetch }
}

/**
 * Vista previa calculada por el servidor con la corrección completa. Solo se muestra la del borrador actual.
 * @param input - Borrador y caja, o null si aún falta algo por elegir.
 */
export function useCorrectionPreview (input: { saleReference: string, cashSessionId: string, draft: CorrectionDraftInput } | null) {
  const client = useApolloClient()
  const key = input ? JSON.stringify(input) : ''
  const [state, setState] = useState<{ key: string, preview: CorrectionPreview | null, error: string | null }>({ key: '', preview: null, error: null })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (key === '') {return undefined}
    let alive = true
    // El mismo usuario en otra pestaña o equipo puede haber pedido otra: el servidor atiende la última y esta se repite sola.
    let timer = setTimeout(function preview () {
      client.query<{ quoteSaleCorrection: CorrectionPreview }>({ query: PREVIEW, variables: { input: JSON.parse(key) as unknown }, fetchPolicy: 'no-cache' })
        .then(({ data }) => { if (alive) {setState({ key, preview: data.quoteSaleCorrection, error: null })} })
        .catch((error: unknown) => {
          if (!alive) {return}
          if (wasReplaced(error)) {timer = setTimeout(preview, QUOTE_RETRY_MS)} else {setState({ key, preview: null, error: errorText(error) })}
        })
    }, QUOTE_DELAY_MS)
    return () => { alive = false; clearTimeout(timer) }
  }, [client, key, attempt])
  const current = key !== '' && state.key === key

  return {
    preview: current ? state.preview : null, error: current ? state.error : null, loading: key !== '' && !current,
    reload: () => { setState({ key: '', preview: null, error: null }); setAttempt(value => value + 1) }
  }
}

export function useCorrectionActions () {
  const client = useApolloClient()
  const [request, requesting] = useMutation<{ requestSaleCorrection: SaleCorrection }>(REQUEST, { fetchPolicy: 'no-cache' })
  const [approve, approving] = useMutation<{ approveSaleCorrection: SaleCorrection }>(APPROVE, { fetchPolicy: 'no-cache' })
  const [reject, rejecting] = useMutation<{ rejectSaleCorrection: SaleCorrection }>(REJECT, { fetchPolicy: 'no-cache' })
  const [apply, applying] = useMutation<{ applySaleCorrection: SaleCorrection }>(APPLY, { fetchPolicy: 'no-cache' })

  return {
    busy: requesting.loading || approving.loading || rejecting.loading || applying.loading,
    request: async (input: { saleReference: string, cashSessionId: string, draft: CorrectionDraftInput, reasonCode: string, reason: string, quoteHash: string, idempotencyKey: string }) => { await request({ variables: { input } }) },
    approve: async (input: { id: string, quoteHash: string, login: string | null, password: string }) => { await approve({ variables: { input } }) },
    reject: async (id: string, reason: string) => { await reject({ variables: { id, reason } }) },
    apply: async (id: string, moneyConfirmed: boolean): Promise<SaleCorrection | null> => {
      const { data } = await apply({ variables: { id, moneyConfirmed } })
      const names: ReadonlySet<string> = new Set([...FINANCIAL_QUERY_NAMES, 'CashSession', 'CashSessions', 'CurrentCashSession', 'CashMovements', 'SalePaymentEvidence'])
      // Refrescar lo que esté en pantalla nunca convierte en error una corrección que ya se aplicó.
      void Promise.resolve(client.refetchQueries({ include: 'active', onQueryUpdated: query => names.has(query.queryName ?? '') })).catch(() => undefined)

      return data?.applySaleCorrection ?? null
    }
  }
}

/** Complementos activos de un producto, consultados una vez al abrir su lista. */
export function useCatalogExtras (productId: string | null) {
  const query = useQuery<{ ExtProductFoodsAll: Array<{ exPid: string, extraName: string, extraPrice: number }> | null }>(EXTRAS, { variables: { pId: productId }, skip: !productId, fetchPolicy: 'cache-and-network' })
  const load = useCallback((): CatalogExtra[] => (query.data?.ExtProductFoodsAll ?? []).map(extra => ({ extraId: extra.exPid, name: extra.extraName, unitPrice: Number(extra.extraPrice) })), [query.data])

  return { extras: load(), loading: query.loading }
}
