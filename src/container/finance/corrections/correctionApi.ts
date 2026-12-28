'use client'

import {
  ApolloError, gql, useApolloClient, useMutation, useQuery
} from '@apollo/client'
import { FINANCIAL_QUERY_NAMES } from 'npm-pkg-hook'
import {
  useCallback, useEffect, useRef, useState
} from 'react'

import { confirmWithGoogle, fetchAccountSecurity } from '../../../utils/session/accountSecurity'
import { googleConfirmationEnabled } from '../../../utils/session/identityBroker'
import { errorText } from './correctionFailure'
import { refreshPendingCorrections } from './pendingCorrections'
import type {
  CatalogExtra, CorrectionDraftInput, CorrectionPreview, CorrectionSale, SaleCorrection
} from './types'

const QUOTE = gql`
  fragment SaleCorrectionQuoteFields on SaleCorrectionQuote {
    kind saleReference soldAt registerName drawerName changes originalSessionStatus settlement
    before { methodName paymentKind netMinor taxMinor discountMinor settledMinor lines { name quantity free extras amountMinor } }
    after { methodName paymentKind netMinor taxMinor discountMinor settledMinor lines { name quantity free extras amountMinor } }
    differenceMinor cashDeltaMinor customerDeltaMinor inventory { name delta } profitDeltaMinor
    fiscal { code message } roundingOptions { lowerMinor upperMinor } warnings { code message } blockers { code message productId extraId }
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
      lines { lineId productId name quantity free unitPrice reference barcode catalogState image extras { extraId name quantity unitPrice catalogState image } }
      paymentMethodId paymentMethodName paymentKind settledMinor registerName sessionId sessionStatus sessionMine
      ownSessions { id registerName }
      methods { payId name kind icon rejection }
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
/** Reintentos para saber con qué autoriza el propietario si el servidor no respondió. Al agotarse, solo al volver a la ventana o tras un rechazo. */
const METHOD_RETRY_MS = [2000, 5000, 15_000, 30_000]
const QUOTE_RETRY_MS = 1500
const wasReplaced = (error: unknown): boolean => error instanceof ApolloError && error.graphQLErrors.some(({ extensions }) => extensions?.code === 'CORRECTION_PREVIEW_REPLACED')
const fresh = { fetchPolicy: 'network-only', nextFetchPolicy: 'network-only', notifyOnNetworkStatusChange: true } as const
/** El cliente usa `errorPolicy: 'all'`: un rechazo llegaría resuelto y parecería hecho. Aquí un rechazo siempre lanza. */
const STRICT = { fetchPolicy: 'no-cache', errorPolicy: 'none' } as const

export function useSaleForCorrection (saleReference: string, enabled: boolean) {
  const query = useQuery<{ saleForCorrection: CorrectionSale }>(SALE, { ...fresh, variables: { saleReference }, skip: !enabled || saleReference === '' })
  // Con un error del servidor Apollo vacía `data`: se conserva la venta para no perder lo escrito ni el aviso en pantalla.
  const last = (query.data ?? query.previousData)?.saleForCorrection ?? null
  const sale = last?.saleReference === saleReference ? last : null
  const waiting = Boolean(sale?.open)
  const { startPolling, stopPolling } = query
  useEffect(() => {
    if (!waiting) {return undefined}
    startPolling(WAITING_POLL_MS)
    return () => { stopPolling() }
  }, [waiting, startPolling, stopPolling])

  return { sale, loading: query.loading, error: query.error, refetch: query.refetch }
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
      client.query<{ quoteSaleCorrection: CorrectionPreview }>({ query: PREVIEW, variables: { input: JSON.parse(key) as unknown }, fetchPolicy: 'no-cache', errorPolicy: 'none' })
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

/** Con qué autoriza el propietario desde su sesión. `unknown`: aún no se sabe, o no se pudo consultar. */
export type OwnerMethod = 'google' | 'password' | 'unknown'

export function useCorrectionActions (idStore: string, isOwner: boolean) {
  const client = useApolloClient()
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const waiting = useRef<AbortController | null>(null)
  const [ownerMethod, setOwnerMethod] = useState<OwnerMethod>(() => googleConfirmationEnabled() ? 'unknown' : 'password')
  const [failedChecks, setFailedChecks] = useState(0)
  const lastCheck = useRef(0)
  const checkOwnerMethod = useCallback(() => {
    // Mientras se espera a Google no se cambia lo que está en pantalla: se perdería «Cancelar la espera».
    if (!isOwner || !googleConfirmationEnabled() || waiting.current !== null) {return}
    const check = ++lastCheck.current
    // Si la consulta falla queda lo último que se supo; el servidor decide de todas formas.
    fetchAccountSecurity().then(({ hasPassword }) => {
      if (check === lastCheck.current && waiting.current === null) {setOwnerMethod(hasPassword ? 'password' : 'google')}
    }).catch(() => { if (check === lastCheck.current) {setFailedChecks(count => count + 1)} })
  }, [isOwner])
  // Pudo crear su contraseña en otra pestaña: se vuelve a consultar al regresar.
  useEffect(() => {
    checkOwnerMethod()
    window.addEventListener('focus', checkOwnerMethod)
    return () => { window.removeEventListener('focus', checkOwnerMethod); lastCheck.current += 1 }
  }, [checkOwnerMethod])
  // Sin saberlo se pide la contraseña, y quien entra con Google no tiene: se insiste unas pocas veces.
  useEffect(() => {
    const delay = METHOD_RETRY_MS[failedChecks - 1]
    if (ownerMethod !== 'unknown' || delay === undefined) {return undefined}
    const timer = setTimeout(checkOwnerMethod, delay)
    return () => { clearTimeout(timer) }
  }, [ownerMethod, failedChecks, checkOwnerMethod])
  // Al salir se deja de esperar a Google: nada se autoriza sin que alguien vea el resultado.
  useEffect(() => () => { waiting.current?.abort() }, [])
  const [request, requesting] = useMutation<{ requestSaleCorrection: SaleCorrection }>(REQUEST, STRICT)
  const [approve, approving] = useMutation<{ approveSaleCorrection: SaleCorrection }>(APPROVE, STRICT)
  const [reject, rejecting] = useMutation<{ rejectSaleCorrection: SaleCorrection }>(REJECT, STRICT)
  const [apply, applying] = useMutation<{ applySaleCorrection: SaleCorrection }>(APPLY, STRICT)

  return {
    /** Google autoriza solo mientras la cuenta no tenga contraseña: después, la contraseña es la única prueba. */
    ownerMethod,
    /** Corrección que espera a Google. Bloquea las demás: solo puede haber una ventana a la vez. */
    confirmingId,
    cancelGoogle: () => { waiting.current?.abort() },
    busy: confirmingId !== null || requesting.loading || approving.loading || rejecting.loading || applying.loading,
    request: async (input: { saleReference: string, cashSessionId: string, draft: CorrectionDraftInput, reasonCode: string, reason: string, quoteHash: string, idempotencyKey: string }) => { await request({ variables: { input } }); refreshPendingCorrections(client) },
    approve: async (input: { id: string, quoteHash: string, login: string | null, password: string }) => {
      await approve({ variables: { input } })
        // Solo la clave del propietario en su propia sesión: si su cuenta entra con Google, aparece ese botón.
        .catch((error: unknown) => { if (input.login === null) {checkOwnerMethod()} throw error })
    },
    /** El propietario, desde su sesión: Google confirma exactamente esta corrección, con lo que vio en pantalla. */
    approveWithGoogle: async ({ id, quoteHash }: { id: string, quoteHash: string }) => {
      const controller = new AbortController()
      waiting.current = controller
      setConfirmingId(id)
      const identityProof = await confirmWithGoogle({ action: 'APPROVE_CORRECTION', resource: `${id}:${quoteHash}` }, idStore, controller.signal)
        .finally(() => { waiting.current = null; setConfirmingId(null) })
        .catch((error: unknown) => { checkOwnerMethod(); throw error })
      await approve({ variables: { input: { id, quoteHash, identityProof } } })
        .catch((error: unknown) => { checkOwnerMethod(); throw error })
    },
    reject: async (id: string, reason: string) => { await reject({ variables: { id, reason } }); refreshPendingCorrections(client) },
    apply: async (id: string, moneyConfirmed: boolean): Promise<SaleCorrection | null> => {
      const { data } = await apply({ variables: { id, moneyConfirmed } })
      refreshPendingCorrections(client)
      const names: ReadonlySet<string> = new Set([...FINANCIAL_QUERY_NAMES, 'CashSession', 'CashSessions', 'CurrentCashSession', 'CashMovements', 'SalePaymentEvidence'])
      // Refrescar lo que esté en pantalla nunca convierte en error una corrección que ya se aplicó.
      void Promise.resolve(client.refetchQueries({ include: 'active', onQueryUpdated: query => names.has(query.queryName ?? '') })).catch(() => undefined)

      return data?.applySaleCorrection ?? null
    }
  }
}

/** Complementos activos de un producto, consultados al abrir su lista. Sin `error`, un fallo parecería «no tiene complementos». */
export function useCatalogExtras (productId: string | null) {
  const query = useQuery<{ ExtProductFoodsAll: Array<{ exPid: string, extraName: string, extraPrice: number }> | null }>(EXTRAS, { variables: { pId: productId }, skip: !productId, fetchPolicy: 'cache-and-network', notifyOnNetworkStatusChange: true })
  const load = useCallback((): CatalogExtra[] => (query.data?.ExtProductFoodsAll ?? []).map(extra => ({ extraId: extra.exPid, name: extra.extraName, unitPrice: Number(extra.extraPrice) })), [query.data])

  // Un reintento fallido queda en `error`: la promesa no necesita otro aviso.
  const { refetch } = query
  const retry = useCallback(() => { void refetch().catch(() => undefined) }, [refetch])

  return { extras: load(), loading: query.loading, error: query.error ? errorText(query.error) : null, retry }
}
