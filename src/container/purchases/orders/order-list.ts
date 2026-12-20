import type {
  PurchaseOrder, PurchaseOrderStatus, PurchaseOrderSummary
} from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

import { daysBetween } from '../invoices/invoice-format'

export const PAGE_SIZE = 20

export const ORDER_FILTERS = [
  ['ALL', 'Todas', 'total'],
  ['DRAFT', 'Borradores', 'draft'],
  ['APPROVED', 'Aprobadas', 'approved'],
  ['PARTIALLY_RECEIVED', 'Parciales', 'partiallyReceived'],
  ['RECEIVED', 'Recibidas', 'received'],
  ['CLOSED', 'Cerradas', 'closed'],
  ['CANCELLED', 'Canceladas', 'cancelled']
] as const satisfies ReadonlyArray<readonly [PurchaseOrderStatus | 'ALL', string, keyof PurchaseOrderSummary]>

export const ORDER_STATUS: Record<PurchaseOrderStatus, { tone: StatusTone, icon: string, help: string }> = {
  DRAFT: { tone: 'expired', icon: 'IconEdit', help: 'Revisa los productos y los precios antes de aprobar. La aprobación habilita la recepción sin cambiar tus existencias.' },
  APPROVED: { tone: 'progress', icon: 'IconDelivery', help: 'Registra solo lo que llegó. Esas unidades entrarán al inventario y podrás recibir el resto después.' },
  PARTIALLY_RECEIVED: { tone: 'review', icon: 'IconPartialReceipt', help: 'Recibe lo que falta cuando llegue. Si el proveedor no enviará más, puedes cerrar la orden.' },
  RECEIVED: { tone: 'success', icon: 'IconGoodsReceipt', help: 'Llegó todo lo pedido. Consulta las recepciones y las facturas para revisar lo que queda por pagar.' },
  CLOSED: { tone: 'expired', icon: 'IconArchive', help: 'La orden ya no admite entregas. Se conserva el registro de las unidades recibidas.' },
  CANCELLED: { tone: 'failed', icon: 'IconCancel', help: 'La orden quedó cancelada sin mercancía pendiente ni deuda por este pedido.' }
}

export type OrderFilter = PurchaseOrderStatus | 'ALL' | 'OVERDUE'

export interface OrderView {
  filter: OrderFilter
  page: number
  search: string
  orderId: string | null
  history: boolean
}

export const readOrderView = (params: Pick<URLSearchParams, 'get'>): OrderView => {
  const status = ORDER_FILTERS.find(([value]) => value === params.get('status'))?.[0] ?? 'ALL'
  const page = Number(params.get('page'))
  const orderId = params.get('order') || null
  return {
    filter: params.get('overdue') === '1' ? 'OVERDUE' : status,
    page: Number.isInteger(page) && page > 0 && page <= Math.floor(2147483647 / PAGE_SIZE) ? page : 1,
    search: (params.get('q') ?? '').trim().slice(0, 80),
    orderId,
    history: !!orderId && params.get('history') === '1'
  }
}

/** Estado navegable sin crear una entrada en el historial por cada tecla, filtro o modal. */
export const orderUrl = (view: OrderView, current: string): string => {
  const params = new URLSearchParams(current)
  for (const key of ['status', 'overdue', 'page', 'q', 'order', 'history']) {params.delete(key)}
  if (view.filter === 'OVERDUE') {params.set('overdue', '1')}
  else if (view.filter !== 'ALL') {params.set('status', view.filter)}
  if (view.page > 1) {params.set('page', String(view.page))}
  if (view.search) {params.set('q', view.search)}
  if (view.orderId) {
    params.set('order', view.orderId)
    if (view.history) {params.set('history', '1')}
  }
  const query = params.toString()
  return `/purchases/orders${query ? `?${query}` : ''}`
}

export const awaitingGoods = (status: PurchaseOrderStatus) => status === 'APPROVED' || status === 'PARTIALLY_RECEIVED'

export const orderUnits = (order: Pick<PurchaseOrder, 'lines'>) => {
  const ordered = order.lines.reduce((sum, line) => sum + line.qtyOrdered, 0)
  const received = order.lines.reduce((sum, line) => sum + line.qtyReceived, 0)
  if (!Number.isFinite(ordered) || !Number.isFinite(received) || ordered <= 0) {return null}
  return { ordered, received, remaining: Math.max(0, ordered - received) }
}

/** La fecha prevista se conserva como referencia aunque ya no se espere otra entrega. */
export const deliveryHint = ({ status, expectedDate }: Pick<PurchaseOrder, 'status' | 'expectedDate'>, today: string) => {
  if (!expectedDate || !awaitingGoods(status)) {return null}
  const days = daysBetween(today, expectedDate)
  if (days < 0) {return { tone: 'late', label: `${-days} ${days === -1 ? 'día' : 'días'} de retraso`, icon: 'IconCalendarAlert' }}
  if (days > 7) {return null}
  return { tone: 'soon', label: days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `En ${days} días`, icon: 'IconCalendarClock' }
}

export interface OrderPermissions {
  create: boolean
  edit: boolean
  approve: boolean
  cancel: boolean
  close: boolean
  receive: boolean
  supplier: boolean
  products: boolean
  receipts: boolean
  movements: boolean
  invoices: boolean
  payables: boolean
}

export const primaryAction = (order: PurchaseOrder, can: OrderPermissions) => {
  switch (order.status) {
    case 'DRAFT':
      if (can.edit) {return { kind: 'edit', label: 'Continuar edición' } as const}
      break
    case 'APPROVED':
    case 'PARTIALLY_RECEIVED':
      if (can.receive && orderUnits(order)?.remaining) {
        return { kind: 'receive', label: order.status === 'APPROVED' ? 'Recibir mercancía' : 'Completar recepción' } as const
      }
      break
    case 'RECEIVED':
      if (can.receipts) {return { kind: 'receipts', label: 'Consultar recepción' } as const}
      break
    case 'CLOSED':
      return { kind: 'history', label: 'Ver historial' } as const
  }
  return { kind: 'detail', label: 'Ver detalle' } as const
}

/** Todos los destinos existen en el módulo. Las cuentas por pagar se consultan por tercero. */
export const relatedLinks = (order: PurchaseOrder, can: OrderPermissions) => {
  const supplier = new URLSearchParams({ supplier: order.thirdPartyId })
  const reference = new URLSearchParams({ order: order.id, number: String(order.number) })
  const hasReceipts = order.lines.some(line => line.qtyReceived > 0) || ['PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'].includes(order.status)
  const links: Array<{ key: string, label: string, icon: string, href: string }> = []
  if (can.supplier) {
    links.push({ key: 'supplier', label: 'Ver proveedor', icon: 'IconSupplier', href: `/suppliers?${supplier}` })
    if (can.products) {links.push({ key: 'products', label: 'Productos del proveedor', icon: 'IconBoxes', href: `/suppliers?${supplier}&view=products` })}
  }
  if (hasReceipts && can.receipts) {
    links.push({ key: 'receipts', label: 'Recepciones de la orden', icon: 'IconGoodsReceipt', href: `/purchases/receipts?${reference}` })
    if (can.movements) {links.push({ key: 'movements', label: 'Movimientos de inventario', icon: 'IconStockMovement', href: `/purchases/receipts?${reference}&focus=movements` })}
  }
  if (hasReceipts && can.invoices) {links.push({ key: 'invoices', label: 'Facturas asociadas', icon: 'IconSupplierBill', href: `/purchases/invoices?${reference}` })}
  if (can.payables) {links.push({ key: 'payables', label: 'Cuentas por pagar del proveedor', icon: 'IconSupplierPayment', href: `/purchases/payables?${supplier}` })}
  return links
}
