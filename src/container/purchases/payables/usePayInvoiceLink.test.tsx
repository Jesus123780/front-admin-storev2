import { act, renderHook } from '@testing-library/react'

import { payInvoiceHref, usePayInvoiceLink } from './usePayInvoiceLink'

let mockQuery = ''
const mockRefetch = jest.fn()
// Caché completa con la red en vuelo: `loading: false` y una lista vieja que no debe usarse para decidir.
const mockPayables = jest.fn((_filter: unknown) => ({ items: [], loading: false, errorMessage: null, refetch: mockRefetch }))
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mockQuery) }))
jest.mock('npm-pkg-hook', () => ({ useSupplierPayables: (filter: unknown) => mockPayables(filter) }))

const answer = (items: unknown[]) => ({ data: { supplierPayables: { success: true, message: null, items } } })
const flush = () => act(async () => undefined)
const setup = (enabled = true) => {
  const onPay = jest.fn(), onUnavailable = jest.fn()
  window.history.replaceState(null, '', payInvoiceHref({ id: 'i1', thirdPartyId: 's1' }) + '&supplier=s1')
  mockQuery = window.location.search
  return { onPay, onUnavailable, ...renderHook(({ on }) => usePayInvoiceLink({ enabled: on, onPay, onUnavailable }), { initialProps: { on: enabled } }) }
}
beforeEach(() => { mockRefetch.mockReset(); mockPayables.mockClear() })

it('espera al servidor, abre una vez y limpia la dirección sin tocar otros filtros', async () => {
  let respond: (value: unknown) => void = () => undefined
  mockRefetch.mockReturnValue(new Promise(resolve => { respond = resolve }))
  const view = setup()
  view.rerender({ on: true })
  await flush()
  expect(view.onPay).not.toHaveBeenCalled()
  expect(view.onUnavailable).not.toHaveBeenCalled()
  expect(window.location.search).toContain('payInvoice=i1')
  await act(async () => { respond(answer([{ thirdPartyId: 's1' }])) })
  expect(view.onPay).toHaveBeenCalledWith({ thirdPartyId: 's1' }, 'i1')
  expect(window.location.search).toBe('?supplier=s1')
  mockQuery = window.location.search
  view.rerender({ on: true })
  await flush()
  expect(view.onPay).toHaveBeenCalledTimes(1)
  expect(mockRefetch).toHaveBeenCalledTimes(1)
})

it.each([
  ['sin saldo', () => Promise.resolve(answer([])), 'ya no tiene saldo'],
  ['rechazo de red', () => Promise.reject(new Error('sin conexión')), 'sin conexión'],
  ['success: false', () => Promise.resolve({ data: { supplierPayables: { success: false, message: 'Sin permiso', items: [] } } }), 'Sin permiso'],
  ['resultado ausente', () => Promise.resolve(undefined), 'el servidor no respondió'],
  ['error GraphQL sin datos', () => Promise.resolve({ data: undefined, error: new Error('Sesión vencida') }), 'Sesión vencida']
])('%s: explica por qué no abre y retira la intención', async (_name, respond, reason) => {
  mockRefetch.mockImplementation(respond)
  const view = setup()
  await flush()
  expect(view.onUnavailable).toHaveBeenCalledTimes(1)
  expect(view.onUnavailable).toHaveBeenCalledWith(expect.stringContaining(reason))
  expect(view.onPay).not.toHaveBeenCalled()
  expect(window.location.search).toBe('?supplier=s1')
})

it.each([
  ['respuesta', (settle: { resolve: (value: unknown) => void, reject: (error: Error) => void }) => settle.resolve(answer([{ thirdPartyId: 's1' }]))],
  ['error', (settle: { resolve: (value: unknown) => void, reject: (error: Error) => void }) => settle.reject(new Error('tarde'))]
])('ignora la %s que llega después de salir de la pantalla', async (_name, finish) => {
  let settle = { resolve: (_value: unknown): void => undefined, reject: (_error: Error): void => undefined }
  mockRefetch.mockReturnValue(new Promise((resolve, reject) => { settle = { resolve, reject } }))
  const view = setup()
  view.unmount()
  await act(async () => { finish(settle) })
  expect(view.onPay).not.toHaveBeenCalled()
  expect(view.onUnavailable).not.toHaveBeenCalled()
})

it('sin permiso no consulta ni abre', async () => {
  const view = setup(false)
  await flush()
  expect(mockPayables).toHaveBeenLastCalledWith(expect.objectContaining({ skip: true }))
  expect(mockRefetch).not.toHaveBeenCalled()
  expect(view.onPay).not.toHaveBeenCalled()
  expect(view.onUnavailable).not.toHaveBeenCalled()
})
