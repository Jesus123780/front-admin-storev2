'use client'

import { useApolloClient } from '@apollo/client'
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import {
  CANCEL_NOTICE, type ChannelState, NOTICE_CHANNEL, NOTICE_SETTINGS, NOTICE_STATUSES, type NoticePayload, NOTICES_CHANGED, type NoticeSettings, type OrderNotice, SEND_NOTICE_NOW
} from './graphql'
import { isOlderReading } from './model'
import { mutateNotice } from './mutateNotice'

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
  /** Avisos que aún se pueden evitar, del más antiguo al más reciente. */
  undoables: readonly UndoableNotice[]
  dismissUndoable: (id: string) => void
  /** Lanza solo si el servidor no contestó. */
  cancelNotice: (id: string) => Promise<NoticePayload>
  /** Absent: el rol no puede adelantar avisos. Lanza solo si el servidor no contestó. */
  sendNoticeNow?: (id: string) => Promise<NoticePayload>
  /** Absent: el rol no puede enviar avisos a mano. */
  openSend?: (code: string) => void
  sendingCode: string | null
  closeSend: () => void
  refreshSettings: () => Promise<void>
  refreshChannel: () => Promise<void>
}

const EMPTY: OrderNotices = {
  available: false, settings: null, channel: null, noticeOf: () => undefined, version: 0, trackMove: () => undefined,
  undoables: [], dismissUndoable: () => undefined, cancelNotice: async () => ({ success: false, message: '', code: null }),
  sendingCode: null, closeSend: () => undefined, refreshSettings: async () => undefined, refreshChannel: async () => undefined
}
const OrderNoticesContext = createContext<OrderNotices>(EMPTY)
export const OrderNoticesProvider = OrderNoticesContext.Provider
export const useOrderNoticesContext = (): OrderNotices => useContext(OrderNoticesContext)

const CHANGES_DEBOUNCE_MS = 40
const MAX_CODES = 300
/** El estado de WhatsApp se revisa con la actividad del tablero, como mucho cada tanto. */
const CHANNEL_FRESH_MS = 15_000

/**
 * Estado de los avisos de los pedidos en pantalla: una consulta por lote, invalidada por eventos
 * del servidor (sin sondeo). Un fallo aquí nunca afecta al tablero.
 */
export function useOrderNotices (codes: readonly string[]): OrderNotices {
  const client = useApolloClient()
  const { canOperation, storeId } = useAccess()
  const available = Boolean(storeId) && canOperation('orderNotificationStatuses', 'QUERY')
  const canSend = available && canOperation('sendOrderNotification')
  const canSendNow = available && canOperation('sendOrderNotificationNow')

  const [notices, setNotices] = useState<ReadonlyMap<string, OrderNotice>>(new Map())
  const [settings, setSettings] = useState<NoticeSettings | null>(null)
  const [channel, setChannel] = useState<ChannelState | null>(null)
  const [version, setVersion] = useState(0)
  const [undoables, setUndoables] = useState<readonly UndoableNotice[]>([])
  const [sendingCode, setSendingCode] = useState<string | null>(null)

  const codesKey = useMemo(() => [...new Set(codes)].sort().join('\n'), [codes])
  const visible = useRef<Set<string>>(new Set())
  visible.current = useMemo(() => new Set(codesKey ? codesKey.split('\n') : []), [codesKey])

  // Comercio en pantalla: lo que responda tarde para otro se descarta.
  const scope = useRef(storeId)
  scope.current = storeId
  /** Copia síncrona de `notices`: las respuestas se comparan con lo último aplicado, no con lo último pintado. */
  const known = useRef<ReadonlyMap<string, OrderNotice>>(new Map())
  /** Turno de la última consulta aplicada a cada pedido; una anterior que llega después no la pisa. */
  const applied = useRef(new Map<string, number>())
  const turns = useRef({ statuses: 0, settings: 0, channel: 0 })
  const channelAt = useRef(0)
  /** Relectura pendiente del estado de WhatsApp: una sola, aunque lleguen varias novedades. */
  const channelRecheck = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** La suscripción está entregando novedades. */
  const live = useRef(false)
  /** Certeza de que los avisos están apagados: ajustes leídos con la suscripción activa y sin cambios desde entonces. */
  const knownOff = useRef(false)

  const showNotices = useCallback((next: ReadonlyMap<string, OrderNotice>) => { known.current = next; setNotices(next) }, [])

  useEffect(() => {
    applied.current.clear()
    knownOff.current = false
    channelAt.current = 0
    showNotices(new Map())
    setSettings(null)
    setChannel(null)
    setUndoables([])
    setSendingCode(null)
  }, [storeId, showNotices])

  /** Resuelve false si no se pudo leer. */
  const loadStatuses = useCallback(async (requested: readonly string[]): Promise<boolean> => {
    const asked = new Set(requested.slice(0, MAX_CODES))
    if (!available || asked.size === 0) { return false }
    const turn = ++turns.current.statuses
    try {
      const { data } = await client.query<{ orderNotificationStatuses: OrderNotice[] }>({
        query: NOTICE_STATUSES, variables: { pCodeRefs: [...asked] }, fetchPolicy: 'no-cache'
      })
      if (scope.current !== storeId) { return false }
      const found = new Map(data.orderNotificationStatuses.map(notice => [notice.pCodeRef, notice]))
      const next = new Map([...known.current].filter(([code]) => visible.current.has(code) || asked.has(code)))
      for (const code of asked) {
        if ((applied.current.get(code) ?? 0) > turn) { continue }
        applied.current.set(code, turn)
        const notice = found.get(code)
        if (!notice) { next.delete(code) } else if (!isOlderReading(next.get(code), notice)) { next.set(code, notice) }
      }
      showNotices(next)

      return true
    } catch { return false }
  }, [available, client, showNotices, storeId])

  const refreshSettings = useCallback(async () => {
    if (!available) { return }
    const turn = ++turns.current.settings
    knownOff.current = false
    try {
      const { data } = await client.query<{ orderNotificationSettings: NoticeSettings | null }>({ query: NOTICE_SETTINGS, fetchPolicy: 'no-cache' })
      const loaded = data.orderNotificationSettings
      if (turn !== turns.current.settings || scope.current !== storeId || !loaded) { return }
      knownOff.current = live.current && !loaded.enabled
      setSettings(loaded)
    } catch { /* El tablero sigue sin los avisos. */ }
  }, [available, client, storeId])

  const refreshChannel = useCallback(async () => {
    if (!available) { return }
    const turn = ++turns.current.channel
    clearTimeout(channelRecheck.current)
    channelRecheck.current = undefined
    channelAt.current = Date.now()
    let state: ChannelState | null = null
    try {
      const { data } = await client.query<{ orderNotificationChannel: ChannelState | null }>({ query: NOTICE_CHANNEL, fetchPolicy: 'no-cache' })
      state = data.orderNotificationChannel ?? null
    } catch { /* Sin respuesta no se afirma nada sobre WhatsApp. */ }
    if (turn === turns.current.channel && scope.current === storeId) { setChannel(state) }
  }, [available, client, storeId])
  // El estado de WhatsApp solo interesa con los avisos activos.
  const enabled = settings?.enabled === true
  const enabledNow = useRef(enabled)
  enabledNow.current = enabled
  /** Una novedad con la lectura aún fresca no se descarta: se vuelve a leer en cuanto deje de serlo. */
  const refreshStaleChannel = useCallback(() => {
    const wait = channelAt.current + CHANNEL_FRESH_MS - Date.now()
    if (wait <= 0) { void refreshChannel(); return }
    if (enabledNow.current) { channelRecheck.current ??= setTimeout(() => { void refreshChannel() }, wait) }
  }, [refreshChannel])

  useEffect(() => { void loadStatuses(codesKey ? codesKey.split('\n') : []) }, [codesKey, loadStatuses])
  useEffect(() => { void refreshSettings() }, [refreshSettings])
  // Se revisa al volver a la ventana.
  useEffect(() => {
    if (!enabled) { return undefined }
    void refreshChannel()
    const onFocus = () => { void refreshChannel() }
    window.addEventListener('focus', onFocus)

    return () => {
      window.removeEventListener('focus', onFocus)
      clearTimeout(channelRecheck.current)
      channelRecheck.current = undefined
    }
  }, [enabled, refreshChannel])

  useEffect(() => {
    if (!available || !storeId) { return undefined }
    let disposed = false
    let attempt = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let flush: ReturnType<typeof setTimeout> | undefined
    let stream: { unsubscribe: () => void } | undefined
    const pending = new Set<string>()
    const offline = () => { live.current = false; knownOff.current = false }
    const connect = () => {
      const again = () => {
        if (disposed) { return }
        offline()
        attempt += 1
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)))
      }
      stream = client.subscribe<{ orderNotificationsChanged: ChangedEvent }>({ query: NOTICES_CHANGED, variables: { storeId } }).subscribe({
        next: ({ data }) => {
          const event = data?.orderNotificationsChanged
          if (event?.storeId !== storeId) { return }
          attempt = 0
          live.current = true
          // READY llega en cada (re)conexión: lo ocurrido mientras tanto no se notificó.
          const all = event.eventType === 'READY' || event.eventType === 'SETTINGS'
          if (all) { void refreshSettings() }
          for (const code of all ? visible.current : event.pCodeRefs) { pending.add(code) }
          clearTimeout(flush)
          flush = setTimeout(() => {
            const changed = [...pending].filter(code => visible.current.has(code))
            pending.clear()
            void loadStatuses(changed)
            if (enabledNow.current) { refreshStaleChannel() }
            setVersion(value => value + 1)
          }, CHANGES_DEBOUNCE_MS)
        },
        error: (error: unknown) => {
          offline()
          // Sin permiso o comercio distinto: reintentar no lo arregla.
          if (!/FORBIDDEN|TENANT|UNAUTHENTICATED/i.test(String((error as Error)?.message) + JSON.stringify(error ?? {}))) { again() }
        },
        complete: again
      })
    }
    connect()

    return () => {
      disposed = true
      offline()
      clearTimeout(retry)
      clearTimeout(flush)
      stream?.unsubscribe()
    }
  }, [available, client, storeId, loadStatuses, refreshSettings, refreshStaleChannel])

  const trackMove = useCallback((code: string) => {
    if (knownOff.current) { return }
    void loadStatuses([code]).then(loaded => {
      const notice = loaded ? known.current.get(code) : undefined
      if (notice?.origin === 'AUTO' && notice.status === 'PENDING' && notice.reason === null && notice.sendInMs) {
        const until = Date.now() + notice.sendInMs
        setUndoables(previous => [...previous.filter(item => item.notice.id !== notice.id), { notice, until }])
        refreshStaleChannel()
      }
    })
  }, [loadStatuses, refreshStaleChannel])

  // Si el aviso ya salió, se retiró, espera un reintento o venció el margen, no hay cuenta regresiva que mostrar.
  useEffect(() => {
    if (undoables.length === 0) { return undefined }
    const open = undoables.filter(({ notice, until }) => {
      const current = notices.get(notice.pCodeRef)

      return until > Date.now() && (!current || (current.id === notice.id && current.status === 'PENDING' && current.reason === null))
    })
    if (open.length !== undoables.length) { setUndoables(open); return undefined }
    const next = Math.min(...open.map(item => item.until))
    const timer = setTimeout(() => setUndoables(previous => previous.filter(item => item.until > Date.now())), Math.max(0, next - Date.now()))

    return () => clearTimeout(timer)
  }, [undoables, notices])
  const dismissUndoable = useCallback((id: string) => setUndoables(previous => previous.filter(item => item.notice.id !== id)), [])

  const settleNotice = useCallback(async (mutation: typeof CANCEL_NOTICE, id: string): Promise<NoticePayload> => {
    const payload = await mutateNotice(client, mutation, { id })
    const notice = payload.notification
    // El pedido pudo moverse mientras tanto: su aviso nuevo no se reemplaza por esta respuesta.
    if (notice && !isOlderReading(known.current.get(notice.pCodeRef), notice) && scope.current === storeId && (known.current.get(notice.pCodeRef)?.id ?? id) === id) {
      showNotices(new Map(known.current).set(notice.pCodeRef, notice))
    }

    return payload
  }, [client, showNotices, storeId])
  const cancelNotice = useCallback((id: string) => settleNotice(CANCEL_NOTICE, id), [settleNotice])
  const sendNoticeNow = useCallback((id: string) => settleNotice(SEND_NOTICE_NOW, id), [settleNotice])

  return useMemo(() => ({
    available, settings, channel, noticeOf: (code: string) => notices.get(code), version, trackMove, undoables,
    dismissUndoable, cancelNotice, sendNoticeNow: canSendNow ? sendNoticeNow : undefined, openSend: canSend ? setSendingCode : undefined, sendingCode,
    closeSend: () => setSendingCode(null), refreshSettings, refreshChannel
  }), [available, settings, channel, notices, version, trackMove, undoables, dismissUndoable, cancelNotice, canSendNow, sendNoticeNow, canSend, sendingCode, refreshSettings, refreshChannel])
}
