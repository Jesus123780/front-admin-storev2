import type { DesktopNotice } from '../../hooks/useDesktopNotices'

/** Reglas puras de cada aviso de escritorio: qué hecho merece aviso y con qué texto. */

export interface FinancialItem {
  id: string
  kind: string
  scope: 'TOTAL' | 'PARTIAL' | null
  cancellation: boolean
  saleReference: string
  amountMinor: string
  actorId: string
  actorName: string | null
}

const refundTitle = (item: FinancialItem): string | null => {
  switch (item.kind) {
    case 'REFUND_COMPLETED':
      if (item.cancellation) {return 'Venta cancelada y reembolsada'}
      return item.scope === 'TOTAL' ? 'Devolución total' : 'Devolución parcial'
    case 'REFUND_PENDING': return 'Reembolso por confirmar'
    case 'REFUND_REJECTED': return 'Reembolso rechazado'
    case 'ORDER_CANCELLED_UNPAID': return 'Pedido cancelado sin cobro'
    default: return null
  }
}

/** Un reembolso cambia de estado con el mismo id: cada estado es un hecho distinto. */
export const financialKey = (item: FinancialItem): string => `${item.id}:${item.kind}`

export const refundNotice = (item: FinancialItem, money: (minor: string) => string): DesktopNotice | null => {
  const title = refundTitle(item)
  if (!title) {return null}
  return {
    kind: 'refunds',
    key: financialKey(item),
    title,
    body: [
      `Venta ${item.saleReference}`,
      item.kind === 'ORDER_CANCELLED_UNPAID' ? null : money(item.amountMinor),
      item.actorName
    ].filter(Boolean).join(' · '),
    path: `/orders/${encodeURIComponent(item.saleReference)}`
  }
}

export interface CashSessionItem {
  id: string
  status: string
  varianceMinor?: string | null
  closedBy?: string | null
}

const hasVariance = (session: CashSessionItem): session is CashSessionItem & { varianceMinor: string } =>
  typeof session.varianceMinor === 'string' && !/^-?0+$/.test(session.varianceMinor)

export const cashKey = (session: CashSessionItem): string => `${session.id}:${session.status}`

/** Solo cierres: descuadrados o detenidos a la espera de aprobación. Con conteo ciego la diferencia no llega y no se inventa. */
export const cashNotice = (session: CashSessionItem, money: (minor: string) => string): DesktopNotice | null => {
  const pending = session.status === 'PENDING_APPROVAL'
  if (!pending && (session.status !== 'CLOSED' || !hasVariance(session))) {return null}
  const short = hasVariance(session) && session.varianceMinor.startsWith('-')
  const amount = hasVariance(session) ? `${short ? 'Faltante' : 'Sobrante'} de ${money(session.varianceMinor.replace('-', ''))}` : null
  return {
    kind: 'cash',
    key: cashKey(session),
    title: pending ? 'Cierre de caja por aprobar' : 'Caja cerrada con diferencia',
    body: amount ?? 'Revisa el conteo para completar el cierre.',
    path: pending ? '/finance/cash' : `/finance/cash?tab=history&sessionId=${encodeURIComponent(session.id)}`
  }
}

export interface StockItem { pId: string, pName: string | null, stock: number | null, stockStatus: string | null }

const MAX_STOCK_NOTICES = 3

/** Una vez por producto, estado y día; un lote grande se resume para no llenar la pantalla. */
export const stockNotices = (items: readonly StockItem[], day: string): DesktopNotice[] => {
  const low = items.filter(item => item.stockStatus === 'LOW_STOCK' || item.stockStatus === 'OUT_OF_STOCK')
  if (low.length > MAX_STOCK_NOTICES) {
    return [{
      kind: 'stock',
      key: `group:${day}:${low.map(item => item.pId).sort((a, b) => a.localeCompare(b)).join().slice(0, 150)}`,
      title: 'Stock bajo',
      body: `${low.length} productos están agotados o por agotarse.`,
      path: '/products/units'
    }]
  }
  return low.map(item => {
    const out = item.stockStatus === 'OUT_OF_STOCK'
    return {
      kind: 'stock',
      key: `${item.pId}:${item.stockStatus}:${day}`,
      title: out ? 'Producto agotado' : 'Stock bajo',
      body: `${(item.pName ?? 'Producto').slice(0, 120)}${out ? '' : ` · existencias: ${item.stock ?? 0}`}`,
      path: '/products/units'
    }
  })
}

export const payablesNotice = (summary: { overdueCount: number, dueSoonCount: number }, day: string): DesktopNotice | null => {
  const { overdueCount: overdue, dueSoonCount: soon } = summary
  if (overdue <= 0 && soon <= 0) {return null}
  return {
    kind: 'payables',
    key: `${day}:${overdue}:${soon}`,
    title: overdue > 0 ? 'Facturas de compra vencidas' : 'Facturas de compra por vencer',
    body: [overdue > 0 ? `Vencidas: ${overdue}` : null, soon > 0 ? `Por vencer: ${soon}` : null].filter(Boolean).join(' · '),
    path: '/purchases/payables'
  }
}
