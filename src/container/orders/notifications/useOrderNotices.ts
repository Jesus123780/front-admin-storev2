'use client'

import { useApolloClient } from '@apollo/client'
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import {
  CANCEL_NOTICE, type ChannelState, NOTICE_CHANNEL, NOTICE_SETTINGS, NOTICE_STATUSES, type NoticePayload, NOTICES_CHANGED, type NoticeSettings, type OrderNotice
} from './graphql'

interface ChangedEvent { eventType: 'READY' | 'ORDERS' | 'SETTINGS', storeId: string, pCodeRefs: string[] }
/** Aviso que la persona aún puede evitar tras mover un pedido. */
export interface UndoableNotice { notice: OrderNotice, until: number }

export interface OrderNotices {
  /** El rol puede ver los avisos. */
  available: boolean
  settings: NoticeSettings | null
  channel: ChannelState | null
  noticeOf: (code: string) => OrderNotice | undefined
  /** Cambia con cada novedad: refresca lo que depende de un pedido abierto. */
  version: number
  /** Llamar tras mover un pedido: muestra «No avisar» si se programó un aviso. */
  trackMove: (code: string) => void
  undoable: UndoableNotice | null
  dismissUndoable: () => void
  cancelNotice: (id: string) => Promise<NoticePayload>
  /** Absent: el rol no puede enviar avisos a mano. */
  openSend?: (code: string) => void
  sendingCode: string | null
  closeSend: () => void
  refreshSettings: () => Promise<void>
  refreshChannel: () => Promise<void>
}

const EMPTY: OrderNotices = {
  available: false, settings: null, channel: null, noticeOf: () => undefined, version: 0, trackMove: () => undefined,
  undoable: null, dismissUndoable: () => undefined, cancelNotice: async () => ({ success: false, message: '', code: null }),
  sendingCode: null, closeSend: () => undefined, refreshSettings: async () => undefined, refreshChannel: async () => undefined
}
const OrderNoticesContext = createContext<OrderNotices>(EMPTY)
export const OrderNoticesProvider = OrderNoticesContext.Provider
export const useOrderNoticesContext = (): OrderNotices => useContext(OrderNoticesContext)

const CHANGES_DEBOUNCE_MS = 150
const MAX_CODES = 300

/**
 * Estado de los avisos de los pedidos en pantalla: una consulta por lote, invalidada por eventos
 * del servidor (sin sondeo). Un fallo aquí nunca afecta al tablero.
 */
export function useOrderNotices (codes: readonly string[]): OrderNotices {
  const client = useApolloClient()
  const { canOperation, storeId } = useAccess()
  const available = Boolean(storeId) && canOperation('orderNotificationStatuses', 'QUERY')
  const canSend = available && canOperation('sendOrderNotification')

  const [notices, setNotices] = useState<ReadonlyMap<string, OrderNotice>>(new Map())
  const [settings, setSettings] = useState<NoticeSettings | null>(null)
  const [channel, setChannel] = useState<ChannelState | null>(null)
  const [version, setVersion] = useState(0)
  const [undoable, setUndoable] = useState<UndoableNotice | null>(null)
  const [sendingCode, setSendingCode] = useState<string | null>(null)

  const codesKey = useMemo(() => [...new Set(codes)].sort().join('\n'), [codes])
  const visible = useRef<Set<string>>(new Set())
  visible.current = useMemo(() => new Set(codesKey ? codesKey.split('\n') : []), [codesKey])

  const loadStatuses = useCallback(async (requested: readonly string[]): Promise<OrderNotice[]> => {
    if (!available || requested.length === 0) { return [] }
    try {
      const { data } = await client.query<{ orderNotificationStatuses: OrderNotice[] }>({
        query: NOTICE_STATUSES, variables: { pCodeRefs: requested.slice(0, MAX_CODES) }, fetchPolicy: 'no-cache'
      })
      const found = data.orderNotificationStatuses
      setNotices(previous => {
        const next = new Map([...previous].filter(([code]) => visible.current.has(code) && !requested.includes(code)))
        for (const notice of found) { next.set(notice.pCodeRef, notice) }

        return next
      })

      return found
    } catch { return [] }
  }, [available, client])

  const refreshSettings = useCallback(async () => {
    if (!available) { return }
    try {
      const { data } = await client.query<{ orderNotificationSettings: NoticeSettings }>({ query: NOTICE_SETTINGS, fetchPolicy: 'no-cache' })
      setSettings(data.orderNotificationSettings)
    } catch { /* El tablero sigue sin los avisos. */ }
  }, [available, client])

  const refreshChannel = useCallback(async () => {
    if (!available) { return }
    try {
      const { data } = await client.query<{ orderNotificationChannel: ChannelState }>({ query: NOTICE_CHANNEL, fetchPolicy: 'no-cache' })
      setChannel(data.orderNotificationChannel)
    } catch { setChannel(null) }
  }, [available, client])

  useEffect(() => { void loadStatuses(codesKey ? codesKey.split('\n') : []) }, [codesKey, loadStatuses])
  useEffect(() => { void refreshSettings() }, [refreshSettings])
  // El estado de WhatsApp solo interesa con los avisos activos; se revisa al volver a la ventana.
  const enabled = settings?.enabled === true
  useEffect(() => {
    if (!enabled) { return undefined }
    void refreshChannel()
    const onFocus = () => { void refreshChannel() }
    window.addEventListener('focus', onFocus)

    return () => window.removeEventListener('focus', onFocus)
  }, [enabled, refreshChannel])

  useEffect(() => {
    if (!available || !storeId) { return undefined }
    let disposed = false
    let attempt = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let flush: ReturnType<typeof setTimeout> | undefined
    let stream: { unsubscribe: () => void } | undefined
    const pending = new Set<string>()
    const connect = () => {
      const again = () => {
        if (disposed) { return }
        attempt += 1
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)))
      }
      stream = client.subscribe<{ orderNotificationsChanged: ChangedEvent }>({ query: NOTICES_CHANGED, variables: { storeId } }).subscribe({
        next: ({ data }) => {
          const event = data?.orderNotificationsChanged
          if (event?.storeId !== storeId) { return }
          attempt = 0
          if (event.eventType === 'SETTINGS') { void refreshSettings(); return }
          for (const code of event.eventType === 'READY' ? visible.current : event.pCodeRefs) { pending.add(code) }
          clearTimeout(flush)
          flush = setTimeout(() => {
            const changed = [...pending].filter(code => visible.current.has(code))
            pending.clear()
            void loadStatuses(changed)
            setVersion(value => value + 1)
          }, CHANGES_DEBOUNCE_MS)
        },
        error: (error: unknown) => {
          // Sin permiso o comercio distinto: reintentar no lo arregla.
          if (!/FORBIDDEN|TENANT|UNAUTHENTICATED/i.test(String((error as Error)?.message) + JSON.stringify(error ?? {}))) { again() }
        },
        complete: again
      })
    }
    connect()

    return () => {
      disposed = true
      clearTimeout(retry)
      clearTimeout(flush)
      stream?.unsubscribe()
    }
  }, [available, client, storeId, loadStatuses, refreshSettings])

  const trackMove = useCallback((code: string) => {
    if (!enabled) { return }
    void loadStatuses([code]).then(([notice]) => {
      if (notice?.origin === 'AUTO' && notice.status === 'PENDING' && notice.reason === null && notice.sendInMs) {
        setUndoable({ notice, until: Date.now() + notice.sendInMs })
      }
    })
  }, [enabled, loadStatuses])

  // Si el aviso ya salió, se retiró o venció el margen, no hay nada que evitar.
  useEffect(() => {
    if (!undoable) { return undefined }
    const current = notices.get(undoable.notice.pCodeRef)
    if (current && (current.id !== undoable.notice.id || current.status !== 'PENDING')) { setUndoable(null); return undefined }
    const timer = setTimeout(() => setUndoable(null), Math.max(0, undoable.until - Date.now()))

    return () => clearTimeout(timer)
  }, [undoable, notices])

  const cancelNotice = useCallback(async (id: string): Promise<NoticePayload> => {
    const { data } = await client.mutate<{ cancelOrderNotification: NoticePayload }>({ mutation: CANCEL_NOTICE, variables: { id } })
    const payload = data!.cancelOrderNotification
    const notice = payload.notification
    if (notice) { setNotices(previous => new Map(previous).set(notice.pCodeRef, notice)) }

    return payload
  }, [client])

  return useMemo(() => ({
    available, settings, channel, noticeOf: (code: string) => notices.get(code), version, trackMove, undoable,
    dismissUndoable: () => setUndoable(null), cancelNotice, openSend: canSend ? setSendingCode : undefined, sendingCode,
    closeSend: () => setSendingCode(null), refreshSettings, refreshChannel
  }), [available, settings, channel, notices, version, trackMove, undoable, cancelNotice, canSend, sendingCode, refreshSettings, refreshChannel])
}
