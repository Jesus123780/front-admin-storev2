'use client'

import { useRouter } from 'next/navigation'
import {
 useGetSale, useWhatsappIncomingMessages, type WhatsappIncomingMessage 
} from 'npm-pkg-hook'
import {
 type MessageNotice, MessageNotices,type MessageNoticeSale 
} from 'pkg-components'
import {
 useCallback, useEffect, useRef, useState 
} from 'react'

import {
 clientName, extractSale, FALLBACK_ORDER_STATUSES, formatCOP, formatOrderTime, orderAmount, orderStatusName 
} from '@/container/orders/utils/orders'
import { useAccess } from '@/context/AccessContext'
import { notifyDesktop } from '@/hooks/useDesktopNotices'
import { displayWhatsappPhone, saleDetailHref } from '@/utils/whatsapp/incomingMessage'

/** How long a notice stays: longer when it mentions a sale someone may want to open. */
export const NOTICE_MS = 20_000
export const NOTICE_WITH_SALE_MS = 60_000
export const MAX_NOTICES = 3

interface WhatsAppMessageListenerProps {
  idStore: string
}

/**
 * Shows, on any screen, who wrote to the store's WhatsApp and what. When the
 * message mentions a sale (T-12345678) it is looked up and can be opened in
 * the orders side panel. Only for whoever manages the store's WhatsApp (the
 * backend enforces it too); nothing is stored.
 */
export default function WhatsAppMessageListener({ idStore }: WhatsAppMessageListenerProps) {
  const { can } = useAccess()
  const canManage = can('whatsapp', 'update')
  const canViewSales = can('orders', 'read')
  const router = useRouter()
  const { handleGetSale } = useGetSale()
  const [notices, setNotices] = useState<MessageNotice[]>([])
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id)
    if (timer) {clearTimeout(timer)}
    timers.current.delete(id)
    setNotices(previous => previous.filter(notice => notice.id !== id))
  }, [])

  const keepFor = useCallback((id: string, ms: number) => {
    const previous = timers.current.get(id)
    if (previous) {clearTimeout(previous)}
    timers.current.set(id, setTimeout(() => { dismiss(id) }, ms))
  }, [dismiss])

  const setSale = useCallback((id: string, sale: MessageNoticeSale) => {
    setNotices(previous => previous.map(notice => (notice.id === id ? { ...notice, sale } : notice)))
  }, [])

  const lookUpSale = useCallback(async (id: string, code: string) => {
    try {
      const { order, error } = extractSale(await handleGetSale(code))
      if (!order) {
        setSale(id, { code, state: 'missing', reason: error ?? `No encontramos la venta ${code} en este comercio.` })
        return
      }
      // Concurrent lazy queries can resolve with another code's result: never show it as this sale.
      if (order.pCodeRef !== code) {throw new Error(`Respuesta de otra venta (${order.pCodeRef})`)}
      const amount = orderAmount(order)
      setSale(id, {
        code,
        state: 'found',
        summary: [
          [clientName(order), amount === null ? null : formatCOP(amount)].filter(Boolean).join(' · '),
          orderStatusName(order, FALLBACK_ORDER_STATUSES)
        ].filter(Boolean)
      })
    } catch {
      setSale(id, { code, state: 'missing', reason: `No se pudo consultar la venta ${code}. Ábrela desde Órdenes.` })
    }
  }, [handleGetSale, setSale])

  const onMessage = useCallback((message: WhatsappIncomingMessage) => {
    const phone = displayWhatsappPhone(message.phone)
    const code = message.saleCode
    const notice: MessageNotice = {
      id: message.id,
      sender: message.senderName ?? phone ?? 'Contacto de WhatsApp',
      detail: message.senderName ? phone : null,
      text: message.text,
      time: formatOrderTime(message.receivedAt),
      sale: code
        ? (canViewSales ? { code, state: 'loading' } : { code, state: 'missing', reason: `Menciona la venta ${code}. No tienes permiso para ver ventas.` })
        : null
    }
    // Sin el texto: el aviso del sistema puede quedar visible con la pantalla bloqueada.
    notifyDesktop({
      kind: 'whatsapp',
      key: message.id,
      title: 'Nuevo mensaje de WhatsApp',
      body: `${notice.sender.slice(0, 120)}${code ? ` · Venta ${code}` : ''}`,
      path: code && canViewSales ? saleDetailHref(code) : '/whatsapp'
    })
    setNotices(previous => {
      const next = [notice, ...previous]
      for (const dropped of next.slice(MAX_NOTICES)) {
        const timer = timers.current.get(dropped.id)
        if (timer) {clearTimeout(timer)}
        timers.current.delete(dropped.id)
      }
      return next.slice(0, MAX_NOTICES)
    })
    keepFor(notice.id, code ? NOTICE_WITH_SALE_MS : NOTICE_MS)
    if (code && canViewSales) {void lookUpSale(notice.id, code)}
  }, [canViewSales, keepFor, lookUpSale])

  useWhatsappIncomingMessages({ storeId: idStore || null, skip: !idStore || !canManage, onMessage })

  // Another store or lost permission: the previous notices no longer belong here.
  useEffect(() => {
    setNotices([])
    for (const timer of timers.current.values()) {clearTimeout(timer)}
    timers.current.clear()
  }, [idStore, canManage])

  useEffect(() => () => {
    for (const timer of timers.current.values()) {clearTimeout(timer)}
  }, [])

  const viewSale = useCallback((code: string) => {
    router.push(saleDetailHref(code))
  }, [router])

  return <MessageNotices notices={notices} onDismiss={dismiss} onViewSale={canViewSales ? viewSale : undefined} />
}
