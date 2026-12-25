import {
 act, renderHook, waitFor 
} from '@testing-library/react'

import type { OrderNotice } from './graphql'
import { useOrderNotices } from './useOrderNotices'

const query = jest.fn()
const mutate = jest.fn()
let emit: (event: object) => void
let drop: (error: unknown) => void
const unsubscribe = jest.fn()
const client = {
  query: (options: { query: string, variables?: object }) => query(options.query, options.variables),
  mutate: (options: object) => mutate(options),
  subscribe: () => ({ subscribe: ({ next, error }: { next: (value: object) => void, error: (cause: unknown) => void }) => { drop = error; emit = event => next({ data: { orderNotificationsChanged: event } }); return { unsubscribe } } })
}
jest.mock('@apollo/client', () => ({ gql: (parts: string[]) => /(?:query|mutation|subscription) (\w+)/.exec(parts[0])?.[1], useApolloClient: () => client }))
let allowed = true
const denied = new Set<string>()
let storeId = 's1'
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ storeId, canOperation: (name: string) => allowed && !denied.has(name) }) }))

const notice = (values: Partial<OrderNotice> = {}): OrderNotice => ({
  id: 'n1', pCodeRef: 'A1', statusId: 'st', stageName: 'Listos', origin: 'AUTO', status: 'PENDING', reason: null, attempts: 0,
  recipientTail: '4567', createdAt: '', sendInMs: 15_000, processedAt: null, ...values
})
let current: OrderNotice[]
let enabled: boolean
let channel: string
const codes = ['A1', 'B1']

beforeEach(() => {
  jest.clearAllMocks()
  allowed = true
  denied.clear()
  storeId = 's1'
  enabled = true
  channel = 'CONNECTED'
  current = [notice()]
  query.mockImplementation(async (name: string) => ({
    data: { orderNotificationSettings: { enabled, stages: [] }, orderNotificationChannel: channel, orderNotificationStatuses: current, name }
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
    await waitFor(() => expect(result.current.undoables.map(item => item.notice.id)).toEqual(['n1']))
    current = [notice({ status: 'SENT' })]
    act(() => emit({ eventType: 'ORDERS', storeId: 's1', pCodeRefs: ['A1'] }))
    await waitFor(() => expect(result.current.undoables).toEqual([]))
  })

  it('un aviso que espera a WhatsApp no ofrece cuenta regresiva', async () => {
    current = [notice({ reason: 'NOT_CONNECTED' })]
    const { result } = renderHook(() => useOrderNotices(codes))
    await waitFor(() => expect(result.current.settings?.enabled).toBe(true))
    await act(async () => { result.current.trackMove('A1') })
    expect(result.current.undoables).toEqual([])
  })

  it('sin permiso (o con un servidor anterior) no consulta nada', async () => {
    allowed = false
    const { result } = renderHook(() => useOrderNotices(codes))
    await act(async () => undefined)
    expect(query).not.toHaveBeenCalled()
    expect(result.current.openSend).toBeUndefined()
  })

  const ready = async () => {
    const view = renderHook(() => useOrderNotices(codes))
    await waitFor(() => expect(view.result.current.settings).not.toBeNull())
    await waitFor(() => expect(view.result.current.noticeOf('A1')).toBeDefined())

    return view
  }
  const ids = (view: { result: { current: ReturnType<typeof useOrderNotices> } }) => view.result.current.undoables.map(item => item.notice.id)
  const event = (eventType: string, pCodeRefs: string[] = []) => emit({ eventType, storeId: storeId, pCodeRefs })
  const other = notice({ id: 'n2', pCodeRef: 'B1' })

  describe('evitar un aviso', () => {
    const twoMoves = async () => {
      current = [notice(), other]
      const view = await ready()
      await act(async () => { view.result.current.trackMove('A1') })
      await act(async () => { view.result.current.trackMove('B1') })
      expect(ids(view)).toEqual(['n1', 'n2'])

      return view
    }

    it('dos movimientos seguidos conservan cada uno su «No avisar»; cancelar uno no toca el otro', async () => {
      const view = await twoMoves()
      mutate.mockResolvedValue({ data: { cancelOrderNotification: { success: true, message: '', code: null, notification: notice({ status: 'SKIPPED', reason: 'USER', sendInMs: null }) } } })
      await act(async () => { await view.result.current.cancelNotice('n1') })
      expect(ids(view)).toEqual(['n2'])
      expect(view.result.current.noticeOf('A1')?.status).toBe('SKIPPED')
      act(() => view.result.current.dismissUndoable('n1'))
      expect(ids(view)).toEqual(['n2'])
    })

    it('cada aviso vence por su cuenta', async () => {
      current = [notice({ sendInMs: 60 }), other]
      const view = await ready()
      await act(async () => { view.result.current.trackMove('A1'); view.result.current.trackMove('B1') })
      await waitFor(() => expect(ids(view)).toEqual(['n2']))
    })

    it('si ya había salido devuelve la respuesta del servidor', async () => {
      const view = await ready()
      mutate.mockResolvedValue({ data: { cancelOrderNotification: { success: false, message: 'El aviso ya había salido.', code: 'ALREADY_SENT', notification: null } } })
      await expect(view.result.current.cancelNotice('n1')).resolves.toMatchObject({ success: false, code: 'ALREADY_SENT' })
      expect(view.result.current.noticeOf('A1')?.status).toBe('PENDING')
    })

    it('sin respuesta lanza y conserva el aviso para reintentar', async () => {
      const view = await twoMoves()
      mutate.mockRejectedValue(new Error('Failed to fetch'))
      await expect(view.result.current.cancelNotice('n1')).rejects.toThrow('Verifica la conexión')
      expect(ids(view)).toEqual(['n1', 'n2'])
    })

    it('cancelar tarde no reemplaza el aviso de un movimiento posterior', async () => {
      const view = await ready()
      current = [notice({ id: 'n9' })]
      await act(async () => { view.result.current.trackMove('A1') })
      mutate.mockResolvedValue({ data: { cancelOrderNotification: { success: true, message: '', code: null, notification: notice({ status: 'SKIPPED' }) } } })
      await act(async () => { await view.result.current.cancelNotice('n1') })
      expect(view.result.current.noticeOf('A1')?.id).toBe('n9')
    })
  })

  describe('enviar ahora', () => {
    const answer = (values: Partial<OrderNotice>) => ({ data: { sendOrderNotificationNow: { success: true, message: '', code: null, notification: notice(values) } } })

    it('solo se ofrece con su propio permiso', async () => {
      expect((await ready()).result.current.sendNoticeNow).toBeDefined()
      denied.add('sendOrderNotificationNow')
      const view = await ready()
      expect(view.result.current.sendNoticeNow).toBeUndefined()
      expect(view.result.current.openSend).toBeDefined()
    })

    it('una respuesta que llega después de que el aviso salió no lo devuelve a «por enviar»', async () => {
      const view = await ready()
      let release: (value: unknown) => void = () => undefined
      mutate.mockReturnValue(new Promise(resolve => { release = resolve }))
      const sending = view.result.current.sendNoticeNow!('n1')
      current = [notice({ status: 'SENT', sendInMs: null })]
      act(() => event('ORDERS', ['A1']))
      await waitFor(() => expect(view.result.current.noticeOf('A1')?.status).toBe('SENT'))
      await act(async () => { release(answer({ sendInMs: 0 })); await sending })
      expect(view.result.current.noticeOf('A1')?.status).toBe('SENT')
    })

    it('no reemplaza el aviso de un movimiento posterior', async () => {
      const view = await ready()
      current = [notice({ id: 'n9' })]
      await act(async () => { view.result.current.trackMove('A1') })
      mutate.mockResolvedValue(answer({ sendInMs: 0 }))
      await act(async () => { await view.result.current.sendNoticeNow!('n1') })
      expect(view.result.current.noticeOf('A1')?.id).toBe('n9')
    })

    it('un aviso que pasó a esperar un reintento deja de ofrecerse en la barra', async () => {
      const view = await ready()
      await act(async () => { view.result.current.trackMove('A1') })
      expect(ids(view)).toEqual(['n1'])
      current = [notice({ reason: 'SERVICE_DOWN', attempts: 1 })]
      act(() => event('ORDERS', ['A1']))
      await waitFor(() => expect(ids(view)).toEqual([]))
    })
  })

  describe('ajustes al día', () => {
    it.each(['READY', 'SETTINGS'])('%s recarga ajustes y estados', async type => {
      const view = await ready()
      query.mockClear()
      enabled = false
      current = [notice({ status: 'SKIPPED', reason: 'SETTINGS_OFF' })]
      act(() => event(type))
      await waitFor(() => expect(view.result.current.settings?.enabled).toBe(false))
      await waitFor(() => expect(view.result.current.noticeOf('A1')?.status).toBe('SKIPPED'))
      expect(calls('orderNotificationSettings')).toHaveLength(1)
      expect(calls('orderNotificationStatuses')).toEqual([['orderNotificationStatuses', { pCodeRefs: ['A1', 'B1'] }]])
    })

    const off = async () => {
      enabled = false
      const view = await ready()
      await act(async () => { event('READY') })
      await waitFor(() => expect(calls('orderNotificationSettings')).toHaveLength(2))
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 200)) })
      query.mockClear()

      return view
    }

    it('apagados con certeza: mover no consulta', async () => {
      const view = await off()
      await act(async () => { view.result.current.trackMove('A1') })
      expect(query).not.toHaveBeenCalled()
    })

    it('si se corta la suscripción ya no hay certeza: mover consulta una vez', async () => {
      const view = await off()
      act(() => drop(new Error('socket')))
      await act(async () => { view.result.current.trackMove('A1') })
      expect(calls('orderNotificationStatuses')).toHaveLength(1)
      expect(ids(view)).toEqual(['n1'])
    })

    it('apagados pero sin suscripción confirmada: mover consulta', async () => {
      enabled = false
      const view = await ready()
      query.mockClear()
      await act(async () => { view.result.current.trackMove('A1') })
      expect(calls('orderNotificationStatuses')).toHaveLength(1)
    })

    it('si los ajustes no cargaron, mover igual ofrece evitar el aviso', async () => {
      const base = query.getMockImplementation()!
      query.mockImplementation(async (name: string) => {
        if (name === 'orderNotificationSettings') { throw new Error('red') }
        return base(name)
      })
      const view = renderHook(() => useOrderNotices(codes))
      await act(async () => { event('READY') })
      await act(async () => { view.result.current.trackMove('A1') })
      expect(view.result.current.settings).toBeNull()
      expect(ids(view)).toEqual(['n1'])
    })

    it('mover revisa el estado de WhatsApp solo si la última lectura ya es vieja', async () => {
      const view = await ready()
      await waitFor(() => expect(view.result.current.channel).toBe('CONNECTED'))
      query.mockClear()
      channel = 'DISCONNECTED'
      await act(async () => { view.result.current.trackMove('A1') })
      expect(calls('orderNotificationChannel')).toHaveLength(0)
      const now = Date.now()
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 16_000)
      await act(async () => { view.result.current.trackMove('A1') })
      clock.mockRestore()
      expect(calls('orderNotificationChannel')).toHaveLength(1)
      expect(view.result.current.channel).toBe('DISCONNECTED')
    })
  })

  describe('estado de WhatsApp tras una novedad', () => {
    afterEach(() => jest.useRealTimers())
    const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms) })
    /** Avisos activos y estado recién leído (T0), con el reloj en manos de la prueba. */
    const openBoard = async (initial: string) => {
      jest.useFakeTimers()
      channel = initial
      const view = renderHook(() => useOrderNotices(codes))
      await advance(0)
      expect(view.result.current.channel).toBe(initial)
      expect(calls('orderNotificationChannel')).toHaveLength(1)

      return view
    }

    it.each([
      ['vuelve', 'DISCONNECTED', 'CONNECTED', 9_000],
      ['se cae', 'CONNECTED', 'DISCONNECTED', 5_000]
    ])('WhatsApp %s con la lectura fresca: la novedad se atiende al dejar de serlo, no antes', async (_case, before, after, at) => {
      const view = await openBoard(before)
      channel = after
      await advance(at)
      act(() => event('ORDERS', ['A1']))
      await advance(14_999 - at)
      expect(calls('orderNotificationChannel')).toHaveLength(1)
      await advance(1)
      expect(view.result.current.channel).toBe(after)
      expect(calls('orderNotificationChannel')).toHaveLength(2)
    })

    it('varias novedades seguidas dan una sola relectura', async () => {
      await openBoard('CONNECTED')
      for (let i = 0; i < 4; i++) { act(() => event('ORDERS', ['A1'])); await advance(1_000) }
      await advance(60_000)
      expect(calls('orderNotificationChannel')).toHaveLength(2)
    })

    it('una lectura anterior (volver a la ventana) reemplaza la programada', async () => {
      await openBoard('CONNECTED')
      act(() => event('ORDERS', ['A1']))
      await advance(5_000)
      act(() => { window.dispatchEvent(new Event('focus')) })
      await advance(60_000)
      expect(calls('orderNotificationChannel')).toHaveLength(2)
    })

    it.each(['desmontar', 'cambiar de comercio', 'apagar los avisos'])('%s descarta la relectura programada', async how => {
      const view = await openBoard('CONNECTED')
      act(() => event('ORDERS', ['A1']))
      await advance(1_000)
      if (how === 'desmontar') { view.unmount() }
      if (how === 'cambiar de comercio') { storeId = 's2'; enabled = false; view.rerender() }
      if (how === 'apagar los avisos') { enabled = false; act(() => event('SETTINGS')) }
      await advance(1_000)
      query.mockClear()
      await advance(60_000)
      expect(calls('orderNotificationChannel')).toHaveLength(0)
    })

    it('con los avisos apagados, mover no deja relecturas programadas', async () => {
      const view = await openBoard('CONNECTED')
      enabled = false
      await act(async () => { await view.result.current.refreshSettings() })
      await act(async () => { view.result.current.trackMove('A1') })
      expect(ids(view)).toEqual(['n1'])
      await advance(60_000)
      expect(calls('orderNotificationChannel')).toHaveLength(1)
    })
  })

  describe('respuestas fuera de orden', () => {
    /** Deja la siguiente consulta de estados sin responder hasta llamar lo devuelto. */
    const hold = (rows: OrderNotice[]) => {
      let release = () => undefined as void
      const answer = new Promise(resolve => { release = () => resolve({ data: { orderNotificationStatuses: rows } }) })
      const base = query.getMockImplementation()!
      let held = false
      query.mockImplementation((name: string) => {
        if (name === 'orderNotificationStatuses' && !held) { held = true; return answer }
        return base(name)
      })

      return () => release()
    }

    it('una lectura lenta no repone el aviso anterior sobre el nuevo', async () => {
      const view = await ready()
      const release = hold([notice()])
      act(() => view.result.current.trackMove('A1'))
      current = [notice({ id: 'n9' })]
      await act(async () => { view.result.current.trackMove('A1') })
      expect(view.result.current.noticeOf('A1')?.id).toBe('n9')
      await act(async () => { release() })
      expect(view.result.current.noticeOf('A1')?.id).toBe('n9')
      expect(ids(view)).toEqual(['n9'])
    })

    it('una lectura previa a cancelar no lo devuelve a «por enviar»', async () => {
      const view = await ready()
      const release = hold([notice()])
      act(() => view.result.current.trackMove('A1'))
      mutate.mockResolvedValue({ data: { cancelOrderNotification: { success: true, message: '', code: null, notification: notice({ status: 'SKIPPED', reason: 'USER' }) } } })
      await act(async () => { await view.result.current.cancelNotice('n1') })
      await act(async () => { release() })
      expect(view.result.current.noticeOf('A1')?.status).toBe('SKIPPED')
      expect(ids(view)).toEqual([])
    })

    it('al cambiar de comercio empieza de cero y descarta lo que llegue del anterior', async () => {
      const view = await ready()
      await act(async () => { view.result.current.trackMove('A1') })
      act(() => view.result.current.openSend?.('A1'))
      expect(ids(view)).toEqual(['n1'])
      const release = hold([notice()])
      act(() => view.result.current.trackMove('A1'))
      const base = query.getMockImplementation()!
      query.mockImplementation((name: string) => name === 'orderNotificationSettings' ? new Promise(() => undefined) : base(name))
      current = []
      channel = 'NOT_LINKED'
      storeId = 's2'
      await act(async () => { view.rerender() })
      await act(async () => { release() })
      expect(view.result.current.noticeOf('A1')).toBeUndefined()
      expect(view.result.current.settings).toBeNull()
      expect(view.result.current.channel).not.toBe('CONNECTED')
      expect(view.result.current.sendingCode).toBeNull()
      expect(ids(view)).toEqual([])
    })

    /** Consultas que se responden a mano, en el orden que elija la prueba. */
    const manual = () => {
      const waiting: Array<{ name: string, answer: (value: unknown) => void }> = []
      query.mockImplementation((name: string) => new Promise(resolve => {
        waiting.push({ name, answer: value => resolve({ data: { [name]: value } }) })
      }))

      return (name: string) => waiting.filter(item => item.name === name)
    }

    it('lo pedido para un comercio nunca se muestra en otro', async () => {
      const view = await ready()
      const asked = manual()
      let release: (value: unknown) => void = () => undefined
      mutate.mockReturnValue(new Promise(resolve => { release = resolve }))
      let cancelling: Promise<unknown> = Promise.resolve()
      act(() => {
        view.result.current.trackMove('A1')
        void view.result.current.refreshSettings()
        void view.result.current.refreshChannel()
        cancelling = view.result.current.cancelNotice('n1')
      })
      const old = ['orderNotificationStatuses', 'orderNotificationSettings', 'orderNotificationChannel'].map(name => asked(name)[0])
      storeId = 's2'
      // Sin permiso en el comercio nuevo no hay consultas posteriores que tapen una respuesta tardía.
      allowed = false
      await act(async () => { view.rerender() })
      await act(async () => {
        old[0].answer([notice()])
        old[1].answer({ enabled: true, stages: [] })
        old[2].answer('CONNECTED')
      })
      expect(view.result.current.noticeOf('A1')).toBeUndefined()
      expect(view.result.current.settings).toBeNull()
      expect(view.result.current.channel).toBeNull()
      await act(async () => {
        release({ data: { cancelOrderNotification: { success: true, message: '', code: null, notification: notice({ status: 'SKIPPED' }) } } })
        await cancelling
      })
      expect(view.result.current.noticeOf('A1')).toBeUndefined()
    })

    it('ajustes y estado de WhatsApp: gana la última consulta, no la última respuesta', async () => {
      const view = await ready()
      const asked = manual()
      act(() => {
        for (let i = 0; i < 2; i++) { void view.result.current.refreshSettings(); void view.result.current.refreshChannel() }
      })
      await act(async () => {
        asked('orderNotificationSettings')[1].answer({ enabled: true, configured: true, stages: [] })
        asked('orderNotificationChannel')[1].answer('DISCONNECTED')
      })
      await act(async () => {
        asked('orderNotificationSettings')[0].answer({ enabled: false, configured: false, stages: [] })
        asked('orderNotificationChannel')[0].answer('CONNECTED')
      })
      expect(view.result.current.settings?.configured).toBe(true)
      expect(view.result.current.channel).toBe('DISCONNECTED')
    })

    it('si la consulta del movimiento falla no ofrece evitar un aviso anterior', async () => {
      const view = await ready()
      query.mockRejectedValue(new Error('red'))
      await act(async () => { view.result.current.trackMove('A1') })
      expect(ids(view)).toEqual([])
    })
  })
})
