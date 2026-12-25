import {
 act, renderHook, waitFor 
} from '@testing-library/react'

import type { OrderNotice } from './graphql'
import { useOrderNotices } from './useOrderNotices'

const query = jest.fn()
const mutate = jest.fn()
let emit: (event: object) => void
const unsubscribe = jest.fn()
const client = {
  query: (options: { query: string, variables?: object }) => query(options.query, options.variables),
  mutate: (options: object) => mutate(options),
  subscribe: () => ({ subscribe: ({ next }: { next: (value: object) => void }) => { emit = event => next({ data: { orderNotificationsChanged: event } }); return { unsubscribe } } })
}
jest.mock('@apollo/client', () => ({ gql: (parts: string[]) => /(?:query|mutation|subscription) (\w+)/.exec(parts[0])?.[1], useApolloClient: () => client }))
let allowed = true
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ storeId: 's1', canOperation: () => allowed }) }))

const notice = (values: Partial<OrderNotice> = {}): OrderNotice => ({
  id: 'n1', pCodeRef: 'A1', statusId: 'st', stageName: 'Listos', origin: 'AUTO', status: 'PENDING', reason: null, attempts: 0,
  recipientTail: '4567', createdAt: '', sendInMs: 15_000, processedAt: null, ...values
})
let current: OrderNotice[]
const codes = ['A1', 'B1']

beforeEach(() => {
  jest.clearAllMocks()
  allowed = true
  current = [notice()]
  query.mockImplementation(async (name: string) => ({
    data: { orderNotificationSettings: { enabled: true, stages: [] }, orderNotificationChannel: 'CONNECTED', orderNotificationStatuses: current, name }
  }))
})
const calls = (name: string) => query.mock.calls.filter(call => call[0] === name)

describe('useOrderNotices', () => {
  it('consulta todos los pedidos visibles en un solo lote', async () => {
    const { result } = renderHook(() => useOrderNotices(codes))
    await waitFor(() => expect(result.current.noticeOf('A1')?.status).toBe('PENDING'))
    expect(calls('orderNotificationStatuses')).toEqual([['orderNotificationStatuses', { pCodeRefs: ['A1', 'B1'] }]])
  })

  it('una ráfaga de eventos refresca una vez y solo lo visible; otro comercio se ignora', async () => {
    const { result } = renderHook(() => useOrderNotices(codes))
    await waitFor(() => expect(result.current.settings?.enabled).toBe(true))
    query.mockClear()
    current = [notice({ status: 'SENT' })]
    act(() => {
      emit({ eventType: 'ORDERS', storeId: 's2', pCodeRefs: ['B1'] })
      emit({ eventType: 'ORDERS', storeId: 's1', pCodeRefs: ['A1'] })
      emit({ eventType: 'ORDERS', storeId: 's1', pCodeRefs: ['A1', 'ZZ'] })
    })
    await waitFor(() => expect(result.current.noticeOf('A1')?.status).toBe('SENT'))
    expect(calls('orderNotificationStatuses')).toEqual([['orderNotificationStatuses', { pCodeRefs: ['A1'] }]])
  })

  it('tras mover ofrece evitar el aviso y se retira cuando ya salió', async () => {
    const { result } = renderHook(() => useOrderNotices(codes))
    await waitFor(() => expect(result.current.settings?.enabled).toBe(true))
    act(() => result.current.trackMove('A1'))
    await waitFor(() => expect(result.current.undoable?.notice.id).toBe('n1'))
    current = [notice({ status: 'SENT' })]
    act(() => emit({ eventType: 'ORDERS', storeId: 's1', pCodeRefs: ['A1'] }))
    await waitFor(() => expect(result.current.undoable).toBeNull())
  })

  it('un aviso que espera a WhatsApp no ofrece cuenta regresiva', async () => {
    current = [notice({ reason: 'NOT_CONNECTED' })]
    const { result } = renderHook(() => useOrderNotices(codes))
    await waitFor(() => expect(result.current.settings?.enabled).toBe(true))
    await act(async () => { result.current.trackMove('A1') })
    expect(result.current.undoable).toBeNull()
  })

  it('sin permiso (o con un servidor anterior) no consulta nada', async () => {
    allowed = false
    const { result } = renderHook(() => useOrderNotices(codes))
    await act(async () => undefined)
    expect(query).not.toHaveBeenCalled()
    expect(result.current.openSend).toBeUndefined()
  })
})
