'use client'

import Link from 'next/link'
import { type PurchaseOrder, useGoodsReceipts } from 'npm-pkg-hook'
import {
  ActivityTimeline, type ActivityTimelineItem, formatNumber, useDateFormatter
} from 'pkg-components'

import { mediumDate } from '../invoices/invoice-format'
import styles from './orders.module.css'

/** Las recepciones solo se consultan al desplegar el historial de una orden. */
export const OrderHistory = ({ order, canRead }: { order: PurchaseOrder, canRead: boolean }) => {
  const { formatDateTime } = useDateFormatter()
  const receipts = useGoodsReceipts({ purchaseOrderId: order.id, limit: 20, skip: !canRead || !order.approvedAt })
  const events: Array<ActivityTimelineItem & { time: string }> = [{
    id: 'created', title: 'Orden creada', time: order.createdAt, icon: 'IconPurchaseOrder', tone: 'expired',
    meta: order.createdAt ? formatDateTime(order.createdAt, { seconds: false }) : mediumDate(order.issueDate)
  }]
  if (order.approvedAt) {
    events.push({ id: 'approved', title: 'Orden aprobada', time: order.approvedAt, icon: 'IconDelivery', tone: 'progress', meta: formatDateTime(order.approvedAt, { seconds: false }) })
  }
  if (canRead && order.approvedAt) {
    for (const receipt of receipts.items) {
      const href = `/purchases/receipts?${new URLSearchParams({ receipt: receipt.id })}`
      events.push({
        id: receipt.id, title: <Link href={href} prefetch={false}>Recepción #{receipt.number}</Link>,
        icon: 'IconGoodsReceipt', tone: 'success', time: receipt.receivedAt,
        meta: formatDateTime(receipt.receivedAt, { seconds: false }),
        aside: `${formatNumber(receipt.units)} ${receipt.units === 1 ? 'unidad' : 'unidades'}`
      })
      if (receipt.reversedAt) {
        events.push({
          id: `reverse-${receipt.id}`, title: `Recepción #${receipt.number} revertida`, icon: 'IconHistory', tone: 'refunded', time: receipt.reversedAt,
          meta: [formatDateTime(receipt.reversedAt, { seconds: false }), receipt.reverseReason].filter(Boolean).join(' · ')
        })
      }
    }
  }
  if (order.closedAt) {
    const cancelled = order.status === 'CANCELLED'
    events.push({
      id: 'closed', title: cancelled ? 'Orden cancelada' : 'Orden cerrada', time: order.closedAt,
      icon: cancelled ? 'IconCancel' : 'IconArchive', tone: cancelled ? 'failed' : 'expired',
      meta: [formatDateTime(order.closedAt, { seconds: false }), order.closeReason].filter(Boolean).join(' · ')
    })
  }
  events.sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
  return (
    <div className={styles.history}>
      <ActivityTimeline density='compact' items={events} label='Historial de la orden' />
      {canRead && receipts.loading && <span role='status'>Consultando recepciones…</span>}
      {canRead && receipts.errorMessage && <span role='alert'>No se pudieron consultar las recepciones.</span>}
      {canRead && receipts.total > receipts.items.length && (
        <Link href={`/purchases/receipts?${new URLSearchParams({ order: order.id, number: String(order.number) })}`} prefetch={false}>
          Se muestran las 20 recepciones más recientes. Ver las {formatNumber(receipts.total)} recepciones
        </Link>
      )}
    </div>
  )
}
