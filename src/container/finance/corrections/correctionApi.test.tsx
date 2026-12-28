import {
  ApolloClient, ApolloError, ApolloLink, ApolloProvider, InMemoryCache, Observable
} from '@apollo/client'
import {
  act, renderHook, waitFor
} from '@testing-library/react'
import { GraphQLError } from 'graphql'
import React from 'react'

import { createUploadLink } from '../../../../apollo/uploadLink'
import {
 useCatalogExtras, useCorrectionActions, useCorrectionPreview, useSaleForCorrection 
} from './correctionApi'
import { correctionFailure, errorText } from './correctionFailure'

const mockSecurity = jest.fn(); const mockGoogle = jest.fn(); let mockEnabled = false
jest.mock('npm-pkg-hook', () => ({ FINANCIAL_QUERY_NAMES: [] }))
jest.mock('../../../utils/session/accountSecurity', () => ({ fetchAccountSecurity: () => mockSecurity(), confirmWithGoogle: (...args: unknown[]) => mockGoogle(...args) }))
jest.mock('../../../utils/session/identityBroker', () => ({ googleConfirmationEnabled: () => mockEnabled }))

/** El cliente de la aplicación usa `errorPolicy: 'all'`: sin política propia, un rechazo se resuelve como si estuviera hecho. */
const rejecting = (code: string) => new ApolloClient({
  cache: new InMemoryCache(),
  defaultOptions: { mutate: { errorPolicy: 'all' }, query: { errorPolicy: 'all' } },
  link: new ApolloLink(() => Observable.of({ data: null, errors: [new GraphQLError('Rechazado', { extensions: { code } })] }))
})

const DRAFT = { kind: 'PAYMENT' as const, methodId: 'm' }
const wrap = (client: ApolloClient<unknown>) => ({ wrapper: ({ children }: { children: React.ReactNode }) => <ApolloProvider client={client}>{children}</ApolloProvider> })

describe('acciones de corrección', () => {
  it.each([
    ['pedir', 'CORRECTION_STATE', (api: ReturnType<typeof useCorrectionActions>) => api.request({ saleReference: 'T', cashSessionId: 's', draft: DRAFT, reasonCode: 'OTHER', reason: 'motivo', quoteHash: 'h', idempotencyKey: 'k' })],
    ['autorizar', 'CORRECTION_OWNER_DENIED', (api: ReturnType<typeof useCorrectionActions>) => api.approve({ id: 'c', quoteHash: 'h', login: null, password: 'x' })],
    ['aplicar', 'CORRECTION_CHANGED', (api: ReturnType<typeof useCorrectionActions>) => api.apply('c', false)],
    ['descartar', 'CORRECTION_STATE', (api: ReturnType<typeof useCorrectionActions>) => api.reject('c', 'x')]
  ])('un rechazo al %s nunca pasa por hecho', async (_name, code, run) => {
    const { result } = renderHook(() => useCorrectionActions('s', true), { wrapper: ({ children }) => <ApolloProvider client={rejecting(code)}>{children}</ApolloProvider> })
    let error: unknown = null
    await act(async () => { await run(result.current).catch((cause: unknown) => { error = cause }) })
    expect(error).not.toBeNull(); expect(correctionFailure(error, 'x')).toMatchObject({ message: 'Rechazado', field: code === 'CORRECTION_OWNER_DENIED' })
  })
})

it('un rechazo de la vista previa se muestra', async () => {
  const input = { saleReference: 'T', cashSessionId: 's', draft: DRAFT }
  const { result } = renderHook(() => useCorrectionPreview(input), wrap(rejecting('X')))
  await waitFor(() => { expect(result.current.error).toBe('Rechazado') }, { timeout: 2000 })
  expect(result.current.preview).toBeNull()
})

describe('con qué autoriza el propietario', () => {
  const focus = async () => { await act(async () => { window.dispatchEvent(new Event('focus')) }) }
  const mount = async (isOwner = true) => { const view = renderHook(() => useCorrectionActions('s', isOwner), wrap(rejecting('PASSWORD_REQUIRED'))); await act(async () => undefined); return view.result }
  beforeEach(() => { mockEnabled = true; mockSecurity.mockReset().mockResolvedValue({ hasPassword: false }); mockGoogle.mockReset() })
  afterEach(() => { mockEnabled = false })

  it('si la consulta falla no se sabe; al volver a la ventana se consulta otra vez', async () => {
    mockSecurity.mockRejectedValueOnce(new Error('sin red')); const result = await mount(); expect(result.current.ownerMethod).toBe('unknown')
    await focus(); expect(result.current.ownerMethod).toBe('google'); expect(mockSecurity).toHaveBeenCalledTimes(2)
  })
  it.each([
    ['Google no confirma', () => { mockGoogle.mockRejectedValueOnce(new Error('PASSWORD_REQUIRED')) }],
    ['el servidor rechaza la autorización', () => { mockGoogle.mockResolvedValueOnce('prueba') }]
  ])('si %s y ya tiene contraseña, pasa al formulario con una sola consulta', async (_name, arrange) => {
    const result = await mount(); expect(result.current.ownerMethod).toBe('google'); mockSecurity.mockResolvedValue({ hasPassword: true }); arrange()
    await act(async () => { await result.current.approveWithGoogle({ id: 'c', quoteHash: 'h' }).catch(() => undefined) })
    expect(result.current.ownerMethod).toBe('password'); expect(mockSecurity).toHaveBeenCalledTimes(2)
  })
  it('mientras espera a Google no consulta ni cambia la pantalla', async () => {
    const result = await mount(); let stop: (error: Error) => void = jest.fn(); mockGoogle.mockImplementationOnce(() => new Promise((_resolve, reject) => { stop = reject }))
    let pending: Promise<unknown> = Promise.resolve(); await act(async () => { pending = result.current.approveWithGoogle({ id: 'c', quoteHash: 'h' }).catch(() => undefined) })
    await focus(); expect(mockSecurity).toHaveBeenCalledTimes(1); await act(async () => { stop(new Error('x')); await pending }); expect(mockSecurity).toHaveBeenCalledTimes(2)
  })
  it('una respuesta atrasada no pisa la más reciente ni cambia la pantalla durante la espera', async () => {
    const answers: Array<(value: { hasPassword: boolean }) => void> = []; mockSecurity.mockImplementation(() => new Promise(resolve => { answers.push(resolve) }))
    const result = await mount(); await focus(); await act(async () => { answers[1]?.({ hasPassword: false }) }); await act(async () => { answers[0]?.({ hasPassword: true }) }); expect(result.current.ownerMethod).toBe('google')
    await focus(); mockGoogle.mockReturnValueOnce(new Promise(() => undefined)); await act(async () => { void result.current.approveWithGoogle({ id: 'c', quoteHash: 'h' }) })
    await act(async () => { answers[2]?.({ hasPassword: true }) }); expect(result.current.ownerMethod).toBe('google')
  })
  describe('mientras no se sabe', () => {
    beforeEach(() => { jest.useFakeTimers(); mockSecurity.mockRejectedValue(new Error('sin servidor')) })
    afterEach(() => { jest.useRealTimers() })
    const pass = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms) }) }

    it('insiste con espera creciente y para al saberlo', async () => {
      const result = await mount(); await pass(1999); expect(mockSecurity).toHaveBeenCalledTimes(1); await pass(1); expect(mockSecurity).toHaveBeenCalledTimes(2)
      await pass(4999); expect(mockSecurity).toHaveBeenCalledTimes(2); mockSecurity.mockResolvedValue({ hasPassword: false }); await pass(1); expect(result.current.ownerMethod).toBe('google')
      await pass(600_000); expect(mockSecurity).toHaveBeenCalledTimes(3)
    })
    it('se rinde tras cuatro reintentos', async () => {
      const result = await mount(); for (const ms of [2000, 5000, 15_000, 30_000]) {await pass(ms)}
      expect(mockSecurity).toHaveBeenCalledTimes(5); await pass(600_000); expect(mockSecurity).toHaveBeenCalledTimes(5); expect(result.current.ownerMethod).toBe('unknown')
    })
    it('si al volver a la ventana ya se supo, el reintento pendiente se cancela', async () => {
      await mount(); mockSecurity.mockResolvedValue({ hasPassword: true }); await focus(); await pass(600_000); expect(mockSecurity).toHaveBeenCalledTimes(2)
    })
    it('un fallo atrasado no cuenta: ya hay otra consulta en curso', async () => {
      const fails: Array<(error: Error) => void> = []; mockSecurity.mockImplementation(() => new Promise((_resolve, reject) => { fails.push(reject) }))
      await mount(); await focus(); await act(async () => { fails[0]?.(new Error('tarde')) }); await pass(600_000); expect(mockSecurity).toHaveBeenCalledTimes(2)
    })
    it('al salir no queda ningún reintento', async () => {
      const { unmount } = renderHook(() => useCorrectionActions('s', true), wrap(rejecting('X'))); await pass(0); unmount(); await pass(600_000); expect(mockSecurity).toHaveBeenCalledTimes(1)
    })
    it('si no era propietario no insiste', async () => { await mount(false); await pass(600_000); expect(mockSecurity).not.toHaveBeenCalled() })
  })
  it.each([['del propietario en su sesión', null, 'google', 2], ['escrita con otro correo', 'dueno@test.co', 'unknown', 1]] as const)('un rechazo de la clave %s conserva el error', async (_name, login, method, checks) => {
    mockSecurity.mockRejectedValueOnce(new Error('sin servidor')); const result = await mount(); let error: unknown = null
    await act(async () => { await result.current.approve({ id: 'c', quoteHash: 'h', login, password: 'x' }).catch((cause: unknown) => { error = cause }) })
    expect(result.current.ownerMethod).toBe(method); expect(mockSecurity).toHaveBeenCalledTimes(checks); expect((error as ApolloError).graphQLErrors[0]?.extensions?.code).toBe('PASSWORD_REQUIRED')
  })
  it('una clave aceptada no consulta otra vez', async () => {
    const client = new ApolloClient({ cache: new InMemoryCache(), link: new ApolloLink(() => Observable.of({ data: { approveSaleCorrection: null } })) })
    const { result } = renderHook(() => useCorrectionActions('s', true), wrap(client)); await act(async () => undefined)
    await act(async () => { await result.current.approve({ id: 'c', quoteHash: 'h', login: null, password: 'x' }) }); expect(mockSecurity).toHaveBeenCalledTimes(1)
  })
  it.each(['cancelar', 'salir de la pantalla'])('%s corta la espera a Google y no envía la autorización', async how => {
    const sent = jest.fn(); const client = new ApolloClient({ cache: new InMemoryCache(), link: new ApolloLink(operation => { sent(operation.operationName); return Observable.of({ data: { approveSaleCorrection: null } }) }) })
    let signal: AbortSignal | undefined; let answer: (proof: string) => void = jest.fn()
    mockGoogle.mockImplementationOnce((_confirmation: unknown, _store: string, received?: AbortSignal) => new Promise((resolve, reject) => { signal = received; answer = resolve; received?.addEventListener('abort', () => { reject(new Error('Cancelaste la confirmación.')) }) }))
    const { result, unmount } = renderHook(() => useCorrectionActions('s', true), wrap(client)); await act(async () => undefined)
    let outcome: Promise<unknown> = Promise.resolve(); await act(async () => { outcome = result.current.approveWithGoogle({ id: 'c', quoteHash: 'h' }).catch((error: unknown) => error) })
    expect(signal?.aborted).toBe(false); await act(async () => { if (how === 'cancelar') {result.current.cancelGoogle()} else {unmount()} })
    expect(signal?.aborted).toBe(true); await act(async () => { answer('tarde'); await outcome }); expect(await outcome).toEqual(new Error('Cancelaste la confirmación.')); expect(sent).not.toHaveBeenCalled()
  })
  it('no consulta si Google está apagado ni para quien no es propietario', async () => {
    await mount(false); await focus(); mockEnabled = false; const result = await mount(); await focus(); expect(mockSecurity).not.toHaveBeenCalled(); expect(result.current.ownerMethod).toBe('password')
  })
})

describe('fallos HTTP con el enlace real', () => {
  const original = globalThis.fetch
  afterEach(() => { globalThis.fetch = original })
  const attempt = async (answer: () => Promise<unknown>): Promise<unknown> => {
    globalThis.fetch = answer as typeof fetch
    const client = new ApolloClient({ cache: new InMemoryCache(), link: createUploadLink({ uri: 'http://pos.test/graphql' }) })
    const { result } = renderHook(() => useCorrectionActions('s', true), wrap(client)); let error: unknown = null
    await act(async () => { await result.current.approve({ id: 'c', quoteHash: 'h', login: null, password: 'x' }).catch((cause: unknown) => { error = cause }) })
    return error
  }
  const reply = (status: number, body: string) => async () => ({ status, ok: status < 300, headers: new Headers({ 'content-type': 'application/json' }), text: async () => body, json: async () => JSON.parse(body) as unknown })
  const coded = (code: string | undefined, message = 'Motivo del servidor') => JSON.stringify({ errors: [{ message, extensions: { code } }] })

  it.each([
    ['fetch sin respuesta', async () => { throw new TypeError('Load failed') }, 'Sin conexión con el servidor', /No sabemos/],
    ['401 con código', reply(401, coded('UNAUTHENTICATED')), 'Tu sesión venció', /Entra de nuevo/],
    ['sesión expirada sin HTTP de error', reply(200, coded('SESSION_EXPIRED')), 'Tu sesión venció', /Entra de nuevo/],
    ['403 con código conserva el mensaje', reply(403, coded('CORRECTION_FORBIDDEN')), 'No puedes hacer esta acción', /^Motivo del servidor$/],
    ['400 con mensaje sin código', reply(400, coded(undefined)), 'No se pudo', /^Motivo del servidor$/],
    ['error interno con HTTP 200', reply(200, coded('INTERNAL_SERVER_ERROR', 'SQLITE_BUSY')), 'El servidor no confirmó el resultado', /No sabemos/],
    ['500 sin cuerpo', reply(500, '{}'), 'El servidor no confirmó el resultado', /No sabemos/],
    ['502 con HTML', reply(502, '<html>'), 'El servidor no confirmó el resultado', /No sabemos/],
    ['200 ilegible', reply(200, '<html>'), 'El servidor no confirmó el resultado', /No sabemos/],
    ['429 sin cuerpo', reply(429, '{}'), 'Demasiados intentos', /Espera un momento/],
    ['403 sin cuerpo', reply(403, '{}'), 'No puedes hacer esta acción', /no la permitió/],
    ['404 sin cuerpo', reply(404, '{}'), 'No se pudo', /no aceptó/]
  ])('%s', async (_name, answer, title, message) => {
    const error = await attempt(answer); const failure = correctionFailure(error, 'No se pudo')
    expect(failure.title).toBe(title); expect(failure.message).toMatch(message); expect(errorText(error)).not.toMatch(/Response not|Load failed|JSON|Unexpected/)
  })
  it('el Error simple del enlace de sesión conserva su mensaje: no es falta de conexión', () => {
    expect(correctionFailure(new ApolloError({ networkError: new Error('No autenticado') }), 'No se pudo')).toEqual({ title: 'No se pudo', message: 'No autenticado', field: false })
  })
  it('la clave errada con HTTP de error va junto al campo', async () => {
    expect(correctionFailure(await attempt(reply(401, coded('CORRECTION_OWNER_DENIED'))), 'x')).toMatchObject({ message: 'Motivo del servidor', field: true })
  })
})

describe('rechazos del servicio de identidad, antes de enviar la autorización', () => {
  const broker = (status: number, message: string) => correctionFailure(Object.assign(new Error(message), { status }), 'Google no confirmó la autorización', true)
  it.each([
    [429, 'Demasiados intentos'], [403, 'No puedes hacer esta acción'], [500, 'Google no confirmó la autorización'], [503, 'Google no confirmó la autorización']
  ])('%s: titula bien y conserva el mensaje', (status, title) => {
    expect(broker(status, 'Motivo del servidor')).toEqual({ title, message: 'Motivo del servidor', field: false })
  })
})

it.each([
  ['sin red', () => new Observable<never>(observer => { observer.error(new TypeError('Failed to fetch')) })],
  ['con un error del servidor', () => Observable.of({ data: null, errors: [new GraphQLError('x')] })]
])('si el refresco falla %s, la venta sigue en pantalla con su aviso', async (_name, broken) => {
  const loaded = { saleReference: 'T', open: null, versions: [] }; let failing = false
  const client = new ApolloClient({
    cache: new InMemoryCache(), defaultOptions: { watchQuery: { errorPolicy: 'all' } },
    link: new ApolloLink(() => failing ? broken() : Observable.of({ data: { saleForCorrection: loaded } }))
  })
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const { result } = renderHook(() => useSaleForCorrection('T', true), wrap(client))
  await waitFor(() => { expect(result.current.sale).not.toBeNull() }); failing = true
  await act(async () => { await result.current.refetch().catch(() => undefined) })
  expect(result.current.loading).toBe(false); expect(result.current.sale).toMatchObject({ saleReference: 'T' })
  jest.restoreAllMocks()
})

it('un fallo al consultar los complementos no parece una lista vacía, y se puede reintentar', async () => {
  let failing = true
  const client = new ApolloClient({
    cache: new InMemoryCache(), defaultOptions: { watchQuery: { errorPolicy: 'all' } },
    link: new ApolloLink(() => failing ? Observable.of({ data: null, errors: [new GraphQLError('Rechazado')] }) : Observable.of({ data: { ExtProductFoodsAll: [{ __typename: 'E', exPid: 'x', extraName: 'Queso', extraPrice: 1000 }] } }))
  })
  const { result } = renderHook(() => useCatalogExtras('p'), wrap(client))
  await waitFor(() => { expect(result.current.error).toBe('Rechazado') }); expect(result.current).toMatchObject({ extras: [], loading: false })
  act(() => { result.current.retry() }); await waitFor(() => { expect(result.current.loading).toBe(false) }); expect(result.current.error).toBe('Rechazado')
  failing = false; act(() => { result.current.retry() })
  await waitFor(() => { expect(result.current.extras).toEqual([{ extraId: 'x', name: 'Queso', unitPrice: 1000 }]) }); expect(result.current).toMatchObject({ error: null, loading: false })
})

describe('complementos sin respuesta del servidor', () => {
  const OFFLINE = 'No se pudo conectar con el servidor. Inténtalo de nuevo.'
  const QUESO = { data: { ExtProductFoodsAll: [{ __typename: 'E', exPid: 'x', extraName: 'Queso', extraPrice: 1000 }] } }
  /** Cada consulta queda en espera hasta que la prueba la responde. */
  const mount = () => {
    const pending: Array<{ answer: () => void, fail: () => void, refuse: () => void }> = []
    const client = new ApolloClient({
      cache: new InMemoryCache(), defaultOptions: { watchQuery: { errorPolicy: 'all' } },
      link: new ApolloLink(() => new Observable(observer => {
        const send = (value: object) => { observer.next(value); observer.complete() }
        pending.push({ answer: () => { send(QUESO) }, fail: () => { observer.error(new TypeError('Failed to fetch')) }, refuse: () => { send({ data: null, errors: [new GraphQLError('Rechazado')] }) } })
      }))
    })
    const open = () => renderHook(() => useCatalogExtras('p'), wrap(client))
    const settle = async (how: 'answer' | 'fail' | 'refuse') => { await act(async () => { pending.shift()?.[how](); await new Promise(resolve => { setTimeout(resolve, 0) }) }) }
    return { open, settle, pending }
  }

  // Jest falla la prueba si queda una promesa rechazada sin capturar.
  it('sin red lo dice; reintentar vuelve a cargar y otro fallo no deja una promesa sin capturar', async () => {
    const { open, settle, pending } = mount(); const { result } = open(); await settle('fail')
    expect(result.current).toMatchObject({ extras: [], error: OFFLINE, loading: false })
    await act(async () => { result.current.retry() }); expect(result.current.loading).toBe(true); expect(pending).toHaveLength(1)
    await settle('fail'); expect(result.current).toMatchObject({ extras: [], error: OFFLINE, loading: false })
  })
  it.each([
    ['un fallo de red', 'fail', OFFLINE],
    ['un rechazo del servidor', 'refuse', 'Rechazado']
  ] as const)('con datos en caché, %s conserva la lista anterior e informa el error', async (_name, how, error) => {
    const { open, settle } = mount(); const first = open(); await settle('answer'); first.unmount()
    const { result } = open(); expect(result.current).toMatchObject({ loading: true, error: null }); expect(result.current.extras).toHaveLength(1)
    await settle(how); expect(result.current).toMatchObject({ error, loading: false }); expect(result.current.extras.map(({ extraId }) => extraId)).toEqual(['x'])
  })
})
