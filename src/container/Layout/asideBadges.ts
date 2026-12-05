import type { AsideBadges } from 'pkg-components'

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
}

const NOTIFICATION_BADGE_LABEL: Partial<Record<NotificationPermission, string>> = {
  default: 'Notificaciones del dispositivo desactivadas',
  denied: 'Notificaciones bloqueadas en el navegador'
}

/**
 * Contadores del menú lateral. Claves = rutas del menú (mPath/smPath).
 * Solo arma los badges; la frescura depende de cada fuente (ver Layout): pedidos en
 * vivo por suscripción; ventas de hoy solo con la señal financiera (si canSeeFinance);
 * notificaciones según el permiso del navegador.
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
  userConsent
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
      : undefined
  }
}
