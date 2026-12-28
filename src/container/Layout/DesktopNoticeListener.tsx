'use client'

import {
 gql, useApolloClient, useSubscription 
} from '@apollo/client'
import {
  CASH_SESSIONS, INVENTORY_AVAILABILITY, useCashContext, useCashRealtime, useSupplierInvoiceSummary
} from 'npm-pkg-hook'
import { formatCashMinor } from 'pkg-components'
import {
 useCallback, useEffect, useRef 
} from 'react'

import { useAccess } from '@/context/AccessContext'

import { useStoreSettings } from '../../hooks/useAppSettings'
import { notifyDesktop } from '../../hooks/useDesktopNotices'
import {
  cashKey, cashNotice, type CashSessionItem, type FinancialItem, financialKey, payablesNotice, refundNotice, type StockItem, stockNotices
} from './desktopNoticeEvents'

const STOCK_NOTICE_PRODUCT = gql`
  query stockNoticeProduct($pId: ID) {
    productFoodsOne(pId: $pId) { pId pName stock stockStatus }
  }
`

export const STOCK_WAIT_MS = 1500
export const PAYABLES_REFRESH_MS = 60 * 60 * 1000
/** Tope de productos consultados por ráfaga (una importación mueve cientos). */
const MAX_STOCK_LOOKUPS = 20

interface AvailabilityEvent {
  kind: string
  storeId: string
  units: Array<{ unitType: string, unitId: string, onHand: number, managed: boolean }> | null
}

interface DesktopNoticeListenerProps {
  idStore: string
  financialActivity: readonly FinancialItem[]
  /** El servidor ya respondió: una lista vacía es de verdad «sin actividad». */
  financialActivityReady: boolean
}

const localDay = (): string => new Date().toLocaleDateString('en-CA')

/**
 * Solo en la aplicación de escritorio: convierte los eventos en vivo del comercio en avisos del sistema.
 * El interruptor y los tipos los aplica el proceso principal. No escribe datos ni cambia permisos: cada
 * consulta usa la misma autorización de su pantalla. Montar con `key={idStore}`.
 */
export default function DesktopNoticeListener ({ idStore, financialActivity, financialActivityReady }: DesktopNoticeListenerProps) {
  const client = useApolloClient()
  const { can } = useAccess()
  const { settings } = useStoreSettings({ skip: !idStore })

  const canReadFinance = Boolean(idStore) && can('finance', 'read')
  const { data: cashContext } = useCashContext(canReadFinance)
  const cash = cashContext?.cashManagementContext
  const actorId = cash?.actorId ?? null

  // Lo que hizo esta misma persona con la aplicación al frente ya lo está viendo.
  const isOwnAction = useCallback((actor: string | null | undefined) =>
    Boolean(actor) && actor === actorId && document.hasFocus(), [actorId])

  // Cancelaciones y devoluciones. La primera lectura es historia: solo se avisa lo que aparezca después.
  const knownFinancial = useRef<Set<string> | null>(null)
  useEffect(() => {
    // Sin permiso todavía (o tras un fallo) la lista está vacía: tomarla como base avisaría todo el historial.
    if (!financialActivityReady) {return}
    const known = knownFinancial.current
    if (known) {
      for (const item of financialActivity) {
        if (known.has(financialKey(item)) || isOwnAction(item.actorId)) {continue}
        const notice = refundNotice(item, formatCashMinor)
        if (notice) {notifyDesktop(notice)}
      }
    }
    knownFinancial.current = new Set([...(known ?? []), ...financialActivity.map(financialKey)])
  }, [financialActivity, financialActivityReady, isOwnAction])

  // Cierres de caja.
  const knownCash = useRef<Set<string> | null>(null)
  const readCash = useCallback(async () => {
    const { data } = await client.query<{ getCashSessions: CashSessionItem[] }>({ query: CASH_SESSIONS, fetchPolicy: 'no-cache' })
    const sessions = data.getCashSessions
    const known = knownCash.current
    knownCash.current = new Set([...(known ?? []), ...sessions.map(cashKey)])
    if (!known) {return}
    for (const session of sessions) {
      if (known.has(cashKey(session)) || isOwnAction(session.closedBy)) {continue}
      const notice = cashNotice(session, formatCashMinor)
      if (notice) {notifyDesktop(notice)}
    }
  }, [client, isOwnAction])
  useCashRealtime(idStore, canReadFinance && cash?.enabled === true && cash.canRead, event => {
    // READY también tras reconectar: recupera los cierres ocurridos sin conexión.
    if (event.kind === 'READY' || (event.kind === 'CHANGE' && event.topics.includes('SESSION'))) {void readCash().catch(() => undefined)}
  }, () => undefined)

  // Stock bajo o agotado, con la regla del servidor y el interruptor «Avisar stock bajo» del comercio.
  const onHand = useRef(new Map<string, number>())
  const pending = useRef(new Set<string>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const watchStock = Boolean(idStore) && settings.notifyLowStock && can('inventory', 'read')
  const readStock = useCallback(async () => {
    const ids = [...pending.current].slice(0, MAX_STOCK_LOOKUPS)
    pending.current.clear()
    const found = await Promise.all(ids.map(async pId => {
      try {
        const { data } = await client.query<{ productFoodsOne: StockItem | null }>({
          query: STOCK_NOTICE_PRODUCT, variables: { pId }, fetchPolicy: 'no-cache'
        })
        return data.productFoodsOne
      } catch {
        return null
      }
    }))
    stockNotices(found.filter((item): item is StockItem => item !== null), localDay()).forEach(notifyDesktop)
  }, [client])
  useSubscription<{ inventoryAvailability: AvailabilityEvent }>(INVENTORY_AVAILABILITY, {
    skip: !watchStock,
    variables: { storeId: idStore },
    shouldResubscribe: true,
    // Cada evento de stock no debe volver a pintar nada.
    ignoreResults: true,
    onData: ({ data }) => {
      const event = data.data?.inventoryAvailability
      if (event?.kind !== 'CHANGE' || event.storeId !== idStore) {return}
      for (const unit of event.units ?? []) {
        if (unit.unitType !== 'PRODUCT' || !unit.managed) {continue}
        const previous = onHand.current.get(unit.unitId)
        onHand.current.set(unit.unitId, unit.onHand)
        // Una entrada de mercancía o una reserva no es una baja.
        if (previous !== undefined && unit.onHand >= previous) {continue}
        pending.current.add(unit.unitId)
      }
      if (pending.current.size === 0) {return}
      if (timer.current) {clearTimeout(timer.current)}
      timer.current = setTimeout(() => { void readStock() }, STOCK_WAIT_MS)
    }
  })
  useEffect(() => () => { if (timer.current) {clearTimeout(timer.current)} }, [])

  // Facturas de compra: dependen de la fecha, no de un evento; se releen cada hora.
  const { summary, refetch } = useSupplierInvoiceSummary({ skip: !idStore || !can('purchases', 'read') })
  const canReadPurchases = can('purchases', 'read')
  useEffect(() => {
    if (!canReadPurchases) {return undefined}
    const interval = setInterval(() => { void Promise.resolve(refetch()).catch(() => undefined) }, PAYABLES_REFRESH_MS)
    return () => { clearInterval(interval) }
  }, [canReadPurchases, refetch])
  useEffect(() => {
    const notice = summary ? payablesNotice(summary, localDay()) : null
    if (notice) {notifyDesktop(notice)}
  }, [summary])

  return null
}
