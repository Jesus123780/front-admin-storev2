'use client'

import type { ApolloClient as ApolloClientType, NormalizedCacheObject } from '@apollo/client'
import {
  ApolloClient,
  ApolloLink,
  fromPromise,
  Observable,
  split
} from '@apollo/client'
import { onError } from '@apollo/client/link/error'
import { GraphQLWsLink } from '@apollo/client/link/subscriptions'
import { getMainDefinition } from '@apollo/client/utilities'
import { print } from 'graphql'
import { createClient } from 'graphql-ws'
import {
  Cookies,
  SERVICES
} from 'npm-pkg-hook'
import { useMemo } from 'react'

import { accessLink } from '../src/utils/access/accessLink'
import { announceLicenseRequired, LICENSE_REQUIRED } from '../src/utils/license/licenseRequired'
import { backendBaseUrl, cashSocketBaseUrl } from '../src/utils/network/backendUrl'
import { resolveBackendUrl } from '../src/utils/network/resolveBackendUrl'
import { PAIR_PATH,pairHref } from '../src/utils/session/devicePairing'
import { navigateTo } from '../src/utils/session/navigate'
import { clearSessionCookies } from '../src/utils/session/sessionCookies'
import { cache } from './cache'
import { removeDoubleQuotes } from './helpers'
import { deepEqual, isPlainObject } from './helpers/apollo-client.helpers'
import { isLoggedVar } from './helpers/is-logged-var'
import { hasSessionTraces, shouldExpireSessionAt } from './helpers/session-presence'
import {
  clearAccessToken,
  getAccessToken,
  refreshSession
} from './helpers/session-token'
import { typeDefs } from './schema'
import { createUploadLink } from './uploadLink'

export const APOLLO_STATE_PROP_NAME = '__APOLLO_STATE__'

let apolloClient: ApolloClientType<NormalizedCacheObject>

/**
 * 🔑 Build Auth headers
 */
const buildAuthHeaders = () => {
  try {
    if (globalThis.window !== undefined) {
      // Prefer the in-memory access token (kept fresh by proactive/reactive
      // refresh); falls back to the session cookie after a reload.
      const token = getAccessToken()
      const restaurant = removeDoubleQuotes(Cookies.get('restaurant'))
      return {
        authorization: token ? `Bearer ${token}` : 'Bearer',
        restaurant: restaurant ?? '',
        deviceid: '',
      }
    }
    return { authorization: 'Bearer', restaurant: '', deviceid: '' }
  } catch {
    return { authorization: 'Bearer', restaurant: '', deviceid: '' }
  }
}

/**
 * Standardized GraphQL error codes shared with the backend.
 */
const ERROR_CODES = {
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  DEVICE_NOT_PAIRED: 'DEVICE_NOT_PAIRED'
} as const

/**
 * Extracts the GraphQL error code (uppercased) from an error entry.
 */
const getErrorCode = (error: { extensions?: { code?: unknown } }): string =>
  String(error?.extensions?.code ?? '').toUpperCase()

/**
 * A refreshable error is ONLY an expired access token (SESSION_EXPIRED). An
 * expired message without an explicit FORBIDDEN/UNAUTHENTICATED code is also
 * treated as refreshable for backward compatibility with older responses.
 */
const isRefreshableError = (error: {
  message?: string
  extensions?: { code?: unknown }
}): boolean => {
  const code = getErrorCode(error)
  if (code === ERROR_CODES.FORBIDDEN || code === ERROR_CODES.UNAUTHENTICATED) {
    return false
  }
  if (code === ERROR_CODES.SESSION_EXPIRED) { return true }

  const message = String(error?.message ?? '').toLowerCase()
  return (
    message.includes('session expired') ||
    (message.includes('sesión') && message.includes('expir'))
  )
}

/**
 * A hard auth failure (missing/invalid token) that must end the session
 * without attempting a refresh.
 *
 * FORBIDDEN / TENANT_ACCESS_DENIED are NOT session failures: with RBAC they
 * mean "authenticated, but this role cannot do that" (e.g. a cashier opening
 * the dashboard). Logging out on them kicked employees back to /login.
 */
const isHardAuthError = (error: {
  extensions?: { code?: unknown }
}): boolean => {
  return getErrorCode(error) === ERROR_CODES.UNAUTHENTICATED
}

/**
 * Marks the session as expired so the UI (Auth.tsx) performs the real logout.
 * Guarded so a burst of errors only triggers it once.
 */
let lastSessionExpiration = 0
const markSessionExpired = (message?: string): void => {
  if (globalThis.window === undefined) { return }
  // Anonymous visitor (public routes): there is no session to end. Any session cookie counts
  // (the middleware admits on `merchant`): otherwise a stale session stays on an empty shell.
  if (!hasSessionTraces(getAccessToken())) { return }
  // Public page other than / and /login (invitation, register...): residual cookies, not a session
  // to end. Drop them without the logout + /login redirect so the visitor keeps the page.
  if (!shouldExpireSessionAt(globalThis.location.pathname)) {
    clearSessionCookies()
    return
  }
  // Burst guard, time-based so a later session can expire again.
  if (Date.now() - lastSessionExpiration < 5_000) { return }
  lastSessionExpiration = Date.now()
  isLoggedVar({
    state: false,
    expired: true,
    message: message ?? 'La sesión ha expirado',
    code: 403
  })
}

/**
 * The store requires paired devices and this one is not (never paired, revoked, or the requirement
 * was just turned on): open the pairing page and come back. The account session is kept: it may be
 * valid in other stores, and once paired this one is admitted. Guarded against bursts.
 */
let pairingRedirectAt = 0
const sendToDevicePairing = (message?: string): void => {
  if (globalThis.window === undefined) { return }
  const { pathname, search } = globalThis.location
  if (pathname === PAIR_PATH || Date.now() - pairingRedirectAt < 5_000) { return }
  pairingRedirectAt = Date.now()
  // Public pages (temporary access, invitation) show their own pairing step.
  if (!shouldExpireSessionAt(pathname)) {
    if (message) { console.warn('[device-pairing]', message) }
    return
  }
  navigateTo(pairHref(`${pathname}${search}`))
}

/**
 * 🚨 Error link: reactive token refresh.
 *
 * - SESSION_EXPIRED: refresh the access token (single-flight) and retry the
 *   original operation transparently. If refresh fails, end the session.
 * - UNAUTHENTICATED: do NOT refresh; end the session.
 * - FORBIDDEN (permission denied): leave the session alone; the caller
 *   receives the error like any other.
 *
 * The refresh request itself is a plain fetch (see refreshSession), so it can
 * never re-enter this GraphQL error link, preventing refresh retry loops.
 */
const errorLink = onError(({ graphQLErrors, networkError, operation, forward }) => {
  // Auth failures raised while building the server context come back as an
  // HTTP 401 with `{ errors }` and no `data`: Apollo exposes them ONLY as a
  // networkError, so they must be read from its result as well.
  const networkErrors = (networkError as { result?: { errors?: unknown } } | undefined)?.result?.errors
  const errors = [
    ...(graphQLErrors ?? []),
    ...(Array.isArray(networkErrors) ? networkErrors : [])
  ] as Array<{ message?: string, extensions?: { code?: unknown } }>
  if (!errors.length) { return }

  // The store requires paired devices and this one is not (never paired, revoked, or the
  // requirement was just turned on): a refresh cannot fix it. End the session; the login
  // page offers to pair the device.
  const unpaired = errors.find((err) => getErrorCode(err) === ERROR_CODES.DEVICE_NOT_PAIRED)
  if (unpaired) {
    sendToDevicePairing(unpaired.message)
    return
  }

  // The store has no plan: the mutation did not run. With errorPolicy 'all' it resolves without data and most
  // screens only see "no result", so the reason is told here.
  const unlicensed = errors.find((err) => getErrorCode(err) === LICENSE_REQUIRED)
  if (unlicensed) {
    announceLicenseRequired(unlicensed.message)
    return
  }

  // Never retry the same operation twice (no refresh loops).
  if (operation.getContext().sessionRetried) { return }

  const refreshable = errors.find((err) => isRefreshableError(err))
  const hardAuthError = errors.find((err) => isHardAuthError(err))
  if (!refreshable && !hardAuthError) { return }

  // UNAUTHENTICATED may come from a token that another tab already rotated
  // (or an old token without the current auth version): try one refresh
  // before ending the session. A truly revoked session fails the refresh.
  return fromPromise(
    refreshSession().then(
      (token) => ({ token, unavailable: false }),
      () => ({ token: null, unavailable: true })
    )
  ).flatMap(({ token, unavailable }) => {
    if (!token) {
      // Network / 5xx: keep the session, the original error propagates.
      if (!unavailable) {
        markSessionExpired(hardAuthError?.message ?? 'La sesión ha expirado')
        // Public page (temporary access QR, invitation...) opened on a device that keeps an
        // old session: the visitor is anonymous there, so retry once without the dead token
        // instead of reporting the link as invalid.
        if (globalThis.window !== undefined && !shouldExpireSessionAt(globalThis.location.pathname)) {
          clearAccessToken()
          operation.setContext((prev: { headers?: Record<string, string> }) => ({
            sessionRetried: true,
            headers: { ...(prev?.headers ?? {}), authorization: 'Bearer' }
          }))
          return forward(operation)
        }
      }
      return fromPromise(Promise.reject(networkError ?? new Error(errors[0]?.message ?? 'Unauthenticated')))
    }

    operation.setContext((prev: { headers?: Record<string, string> }) => ({
      sessionRetried: true,
      headers: {
        ...(prev?.headers ?? {}),
        authorization: `Bearer ${token}`
      }
    }))

    return forward(operation)
  })
})

/**
 *  GraphQL over HTTP (queries & mutations)
 */
function createHttpLink(service: string) {
  let uri = `${backendBaseUrl()}/graphql`

  if (service === SERVICES.ADMIN_STORE) { uri = `${backendBaseUrl()}/graphql` }
  if (service === SERVICES.WEB_SOCKET_CHAT) { uri = `${process.env.NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET}/graphql` }
  if (service === SERVICES.ADMIN_SERVER) { uri = `${process.env.NEXT_PUBLIC_URL_ADMIN_SERVER_HTTPS}` }

  return createUploadLink({
    uri,
    credentials: 'include',
    headers: buildAuthHeaders(),
  })
}

const cashSocketBase = cashSocketBaseUrl

/** Normalize either an HTTP base URL or an explicit WebSocket endpoint. */
function socketUrl(raw?: string): string | undefined {
  if (!raw) {return undefined}
  const base = resolveBackendUrl(raw).replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:').replace(/\/+$/, '')
  if (!/^wss?:\/\//i.test(base)) {return undefined}
  return base.endsWith('/graphql') ? base : `${base}/graphql`
}

/**
 * `raw` is read on every (re)connection: the desktop runtime config may arrive
 * after this client is created and the backend port changes on restarts.
 */
function createWsLink(raw: () => string | undefined, label: string) {
  if (typeof window === 'undefined') {return null}
  return new GraphQLWsLink(createClient({
    url: () => {
      const url = socketUrl(raw())
      if (!url) { throw new Error(`${label}: WebSocket endpoint unavailable`) }
      return url
    },
    lazy: true,
    keepAlive: 15_000,
    retryAttempts: 10,
    connectionAckWaitTimeout: 10_000,
    connectionParams: () => buildAuthHeaders(),
    on: {
      connected: () => console.info(`[${label}] Connected`),
      closed: event => console.info(`[${label}] Closed`, (event as { code?: number } | undefined)?.code),
      error: error => console.error(`[${label}] WebSocket error`, error)
    }
  }))
}

const BACKEND_SUBSCRIPTIONS = new Set([
  'newStoreOrder', 'StockUpdatedById', 'StockUpdatedAll',
  'reportJobUpdated', 'greetings', 'increment',
  // RBAC: membership revoked/changed in real time.
  'accessChanged'
])

/**
 * Streams re-authorized by the backend on every event: they run on the cash link,
 * which refreshes the token before connecting and restarts the stream on rotation.
 */
const CREDENTIAL_BOUND_SUBSCRIPTIONS = new Set(['cashManagementChanged', 'tableActivity', 'inventoryAvailability', 'pendingSalesActivity', 'whatsappSessionChanged', 'orderNotificationsChanged'])

function isBackendSubscription(query: Parameters<typeof getMainDefinition>[0]): boolean {
  const def = getMainDefinition(query)
  return def.kind === 'OperationDefinition' &&
    def.operation === 'subscription' &&
    def.selectionSet.selections.some(selection =>
      selection.kind === 'Field' && BACKEND_SUBSCRIPTIONS.has(selection.name.value)
    )
}

function unavailableWs(label: string): ApolloLink {
  return new ApolloLink(() => new Observable(observer => {
    observer.error(new Error(`${label}: WebSocket endpoint unavailable`))
  }))
}

/** Decode only for client-side scope checks, never for authorization. */
function readSessionClaims(authorization: string): {sub?: string; exp?: number} {
  try {
    const part = authorization.split(' ')[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')))
  } catch { return {} }
}

/** Each cash stream binds auth headers and tenant to its own operation. */
function createCashWsLink() {
  return new ApolloLink(operation => new Observable(observer => {
    const url = socketUrl(cashSocketBase())
    if (!url || typeof window === 'undefined') { observer.error(new Error('Cash WebSocket unavailable')); return }
    let disposed = false
    let stop: (() => void) | undefined
    let monitor: ReturnType<typeof setInterval> | undefined
    void (async () => {
      let headers = buildAuthHeaders()
      if (headers.restaurant !== operation.variables.storeId) {throw new Error('Cash tenant changed')}
      const claims = readSessionClaims(headers.authorization)
      if (claims.exp && claims.exp * 1000 <= Date.now() + 30000) {
        await refreshSession()
        headers = buildAuthHeaders()
      }
      if (disposed) {return}
      if (headers.restaurant !== operation.variables.storeId || !readSessionClaims(headers.authorization).sub) {throw new Error('Cash auth scope missing')}
      const client = createClient({ url, lazy: true, retryAttempts: 0, connectionParams: () => headers, connectionAckWaitTimeout: 10000 })
      const unsubscribe = client.subscribe({ query: print(operation.query), variables: operation.variables, operationName: operation.operationName }, {
        next: result => observer.next(result as any), error: error => observer.error(error), complete: () => observer.complete()
      })
      stop = () => { unsubscribe(); void client.dispose() }
      if (disposed) { stop(); return }
      // No HTTP polling: compare in-memory credentials only. Restart stream on rotation/logout.
      monitor = setInterval(() => {
        const current = buildAuthHeaders()
        if (current.authorization !== headers.authorization || current.restaurant !== headers.restaurant) {observer.error(new Error('Cash credentials changed'))}
      }, 1000)
    })().catch(error => { if (!disposed) {observer.error(error)} })
    return () => { disposed = true; if (monitor) {clearInterval(monitor);} stop?.() }
  }))
}

function createApolloClient() {
  const ssrMode = typeof window === 'undefined'
  const legacyWsLink = (socketUrl(process.env.NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET)
    ? createWsLink(() => process.env.NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET, 'AdminWS')
    : null) ?? unavailableWs('AdminWS')
  const backendWsLink = createWsLink(
    cashSocketBase,
    'BackendWS'
  ) ?? unavailableWs('BackendWS')
  const cashWsLink = createCashWsLink()

  const httpLink = new ApolloLink((operation, forward) => {
    const { clientName: service, cashScope, rewardsScope, rewardsActor, headers: operationHeaders } = operation.getContext()
    if (cashScope) {
      const headers = buildAuthHeaders()
      if (headers.restaurant !== cashScope.storeId || readSessionClaims(headers.authorization).sub !== cashScope.actorId) {
        return new Observable(observer => { observer.error(new Error('Cash auth scope changed')) })
      }
    }
    if (rewardsScope) {
      const headers = buildAuthHeaders()
      const actor = readSessionClaims(headers.authorization).sub
      const authorization = operationHeaders?.authorization ?? headers.authorization
      if (headers.restaurant !== rewardsScope || !actor || readSessionClaims(authorization).sub !== actor ||
        (rewardsActor && rewardsActor !== actor)) {
        return new Observable(observer => { observer.error(new Error('REWARDS_SESSION_CHANGED')) })
      }
      operation.setContext({ rewardsActor: actor, headers: { ...operationHeaders, ...headers, authorization } })
    }
    const link = createHttpLink(service)
    return link.request(operation, forward)
  })

  // Route subscriptions by their actual GraphQL root field (not operation name).
  // Explicit BACKEND_REALTIME also supports the updated order hook.
  const subscriptionsLink = split(
    operation => {
      const def = getMainDefinition(operation.query)
      return def.kind === 'OperationDefinition' && def.operation === 'subscription' &&
        (operation.getContext().clientName === 'CASH_REALTIME' ||
          def.selectionSet.selections.some(selection => selection.kind === 'Field' && CREDENTIAL_BOUND_SUBSCRIPTIONS.has(selection.name.value)))
    },
    cashWsLink,
    split(
      operation => operation.getContext().clientName === 'BACKEND_REALTIME' || isBackendSubscription(operation.query),
      backendWsLink,
      legacyWsLink
    )
  )

  const splitLink = split(
    ({ query }) => {
      const def = getMainDefinition(query)
      return def.kind === 'OperationDefinition' && def.operation === 'subscription'
    },
    subscriptionsLink,
    // accessLink first: operations the role cannot perform never leave the client.
    ApolloLink.from([accessLink, errorLink, httpLink])
  )

  return new ApolloClient({
    ssrMode,
    // Expone el cliente en `window.__APOLLO_CLIENT__` con las variables de las mutaciones, claves incluidas: nunca en producción.
    connectToDevTools: process.env.NODE_ENV !== 'production',
    link: splitLink,
    cache,
    typeDefs,
    defaultOptions: {
      watchQuery: {
        errorPolicy: 'all',
        fetchPolicy: 'cache-first',
      },
      query: {
        errorPolicy: 'all',
        fetchPolicy: 'cache-first',
      },
      mutate: {
        errorPolicy: 'all',
      },
    },
  })
}


/**
 * Merge two arrays preferring `source` items first then unique `target` items.
 * Mirrors the original merge behavior:
 * result = [ ...source, ...target.filter(t => source.every(s => !isEqual(t,s))) ]
 * @param target - initialState array
 * @param source - existingCache array
 */
const mergeArraysUnique = (target: unknown[], source: unknown[]): unknown[] => {
  const result: unknown[] = []
  // push source items first
  for (const s of source) { result.push(s) }
  // push target items only if not deeply equal to any source item
  for (const t of target) {
    const existsInSource = source.some((s) => deepEqual(s, t))
    if (!existsInSource) { result.push(t) }
  }
  return result
}

/**
 * Deep merge two normalized cache objects.
 * - If both values are arrays -> mergeArraysUnique
 * - If both are plain objects -> recurse
 * - Otherwise take `source` value (existingCache) over `target` (initialState)
 *
 * @param target - initialState (may be null)
 * @param source - existingCache
 */
const mergeDeep = (
  target: Record<string, unknown> | null,
  source: Record<string, unknown>
): Record<string, unknown> => {
  if (!target) { return { ...source } }
  const out: Record<string, unknown> = { ...target }

  for (const key of Object.keys(source)) {
    const sVal = source[key]
    const tVal = out[key]

    if (Array.isArray(tVal) && Array.isArray(sVal)) {
      out[key] = mergeArraysUnique(tVal, sVal)
    } else if (isPlainObject(tVal) && isPlainObject(sVal)) {
      out[key] = mergeDeep(tVal, sVal)
    } else {
      // prefer source (existingCache) to override target (initialState)
      out[key] = sVal
    }
  }

  return out
}

/**
 * Initialize or reuse an Apollo Client, merging an optional initial state
 * into the client's cache. Works both server-side (returns a fresh client)
 * and client-side (singleton).
 *
 * @param initialState - GraphQL normalized cache object (or null)
 * @returns ApolloClient<NormalizedCacheObject>
 *
 * @throws TypeError if initialState is not null and not a plain object
 */
export const initializeApollo = (
  initialState: Record<string, unknown> | null = null
): ApolloClient<NormalizedCacheObject> => {
  // create or reuse local client variable (do not mutate module-level before creation)
  const _apolloClient = apolloClient ?? createApolloClient()

  try {
    if (initialState !== null && !isPlainObject(initialState)) {
      throw new TypeError('initializeApollo: initialState must be null or a plain object')
    }

    if (initialState) {
      const existingCache = _apolloClient.extract()
      const merged = mergeDeep(initialState, existingCache)
      // restore expects NormalizedCacheObject; cast is safe if data shape is correct
      _apolloClient.cache.restore(merged as NormalizedCacheObject)
    }

    // On server, always return a new client instance (per-request).
    if (globalThis.window === undefined) { return _apolloClient }

    // On client, create the singleton once.
    if (!apolloClient) { apolloClient = _apolloClient }

    return _apolloClient
  } catch (error) {
    // Keep behavior deterministic: in case of merge errors, return a fresh client and log.
    // Avoid silently swallowing exceptions that could break app state merging.
    // eslint-disable-next-line no-console
    console.error('initializeApollo error:', error)
    const fallback = createApolloClient()
    if (globalThis.window !== undefined) { apolloClient = fallback }
    return fallback
  }
}

interface PagePropsWithProps {
  props?: Record<string, unknown>;
}

export function addApolloState(
  client: ApolloClientType<NormalizedCacheObject>,
  pageProps: PagePropsWithProps
): PagePropsWithProps {
  if (pageProps?.props) {
    pageProps.props[APOLLO_STATE_PROP_NAME] = client.cache.extract()
  }
  return pageProps
}

export type UseApolloReturn = (initialState: Record<string, unknown> | null) => ApolloClientType<NormalizedCacheObject>;

export function useApollo(initialState: Record<string, unknown> | null): ApolloClientType<NormalizedCacheObject> {
  return useMemo(() => initializeApollo(initialState), [initialState])
}
