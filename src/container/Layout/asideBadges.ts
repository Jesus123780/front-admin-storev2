import type { FiscalAttention, PurchaseAttention } from 'npm-pkg-hook'
import type { AsideBadge, AsideBadges } from 'pkg-components'

import { pendingCorrectionsLabel } from '../finance/corrections/pendingCorrections'

interface AsideBadgesInput {
  canSeeOrders: boolean
  /** Pedidos del inbox de las últimas 24 h (no filtra por estado ni por "visto"). */
  countOrders: number
  canSeeSales: boolean
  salesCount: number
  canSeeNotifications: boolean
  pushNotificationSupported: boolean
  /** `undefined` mientras el hook de notificaciones aún no leyó el permiso. */
  userConsent: NotificationPermission | undefined
  /** Pendientes de compras; null sin permiso de leer compras. */
  purchases?: PurchaseAttention | null
  /** Facturación electrónica por atender; null sin permiso, sin respuesta o sin el módulo. */
  fiscal?: FiscalAttention | null
  /** Correcciones de venta sin resolver; 0 sin permiso. */
  pendingCorrections?: number
}

const plural = (count: number, one: string, many: string): string => count === 1 ? one : many

/** Lo que exige acción (brand/warning) va primero; lo informativo (neutral) solo si no hay nada urgente. */
const purchaseBadges = (purchases: PurchaseAttention): Record<string, AsideBadge | undefined> => {
  const { ordersToApprove, ordersToReceive, receiptsToInvoice, invoicesOverdue, invoicesDueSoon } = purchases
  return {
    'purchases/orders': ordersToApprove > 0
      ? { count: ordersToApprove, tone: 'brand', label: plural(ordersToApprove, 'orden por aprobar', 'órdenes por aprobar') }
      : ordersToReceive > 0
        ? { count: ordersToReceive, tone: 'neutral', label: plural(ordersToReceive, 'orden por recibir', 'órdenes por recibir') }
        : undefined,
    'purchases/receipts': receiptsToInvoice > 0
      ? { count: receiptsToInvoice, tone: 'warning', label: plural(receiptsToInvoice, 'recepción por facturar', 'recepciones por facturar') }
      : undefined,
    'purchases/invoices': invoicesOverdue > 0
      ? { count: invoicesOverdue, tone: 'brand', label: plural(invoicesOverdue, 'factura vencida', 'facturas vencidas') }
      : invoicesDueSoon > 0
        ? { count: invoicesDueSoon, tone: 'warning', label: plural(invoicesDueSoon, 'factura por vencer', 'facturas por vencer') }
        : undefined
  }
}

/** Documentos por atender o, sin ellos, el aviso del rango o del certificado. El detalle está en la bandeja. */
const fiscalBadge = (fiscal: FiscalAttention): AsideBadge | undefined => {
  const count = fiscal.blocked + fiscal.rejected + fiscal.unsent + fiscal.deliveryFailed
  if (count > 0) {return { count, tone: 'brand', label: plural(count, 'documento electrónico por atender', 'documentos electrónicos por atender') }}
  return fiscal.alerts.length > 0 ? { dot: true, tone: 'warning', label: fiscal.alerts[0].message } : undefined
}

const NOTIFICATION_BADGE_LABEL: Partial<Record<NotificationPermission, string>> = {
  default: 'Notificaciones del dispositivo desactivadas',
  denied: 'Notificaciones bloqueadas en el navegador'
}

/**
 * Contadores del menú lateral. Claves = rutas del menú (mPath/smPath).
 * Solo arma los badges; la frescura depende de cada fuente (ver Layout): pedidos en
 * vivo por suscripción; ventas de hoy solo con la señal financiera (si canSeeFinance);
 * notificaciones según el permiso del navegador; compras al navegar dentro de /purchases; facturación electrónica cada pocos minutos;
 * correcciones de venta cada minuto y tras cada acción.
 * El aviso de notificaciones solo aparece con un permiso conocido y no concedido:
 * mientras se inicializa (`undefined`) no se muestra, para que no parpadee.
 */
export const buildAsideBadges = ({
  canSeeOrders,
  countOrders,
  canSeeSales,
  salesCount,
  canSeeNotifications,
  pushNotificationSupported,
  userConsent,
  purchases = null,
  fiscal = null,
  pendingCorrections = 0
}: AsideBadgesInput): AsideBadges => {
  const notificationLabel = userConsent ? NOTIFICATION_BADGE_LABEL[userConsent] : undefined
  return {
    orders: canSeeOrders && countOrders > 0
      ? { count: countOrders, tone: 'brand', label: countOrders === 1 ? 'pedido reciente' : 'pedidos recientes' }
      : undefined,
    'sales/daily': canSeeSales && salesCount > 0
      ? { count: salesCount, tone: 'neutral', label: salesCount === 1 ? 'venta hoy' : 'ventas hoy' }
      : undefined,
    'configuration/notifications': canSeeNotifications && pushNotificationSupported && notificationLabel
      ? { dot: true, tone: 'warning', label: notificationLabel }
      : undefined,
    'finance/electronic-invoicing': fiscal ? fiscalBadge(fiscal) : undefined,
    'finance/corrections': pendingCorrections > 0
      ? { count: pendingCorrections, tone: 'brand', label: pendingCorrectionsLabel(pendingCorrections) }
      : undefined,
    ...(purchases ? purchaseBadges(purchases) : {})
  }
}
