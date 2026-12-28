import { buildAsideBadges } from './asideBadges'

const base = {
  canSeeOrders: true,
  countOrders: 0,
  canSeeSales: true,
  salesCount: 0,
  canSeeNotifications: true,
  pushNotificationSupported: true,
  userConsent: 'granted' as NotificationPermission | undefined
}

describe('contadores del menú lateral', () => {
  it('no muestra el aviso de notificaciones mientras el permiso aún no se conoce (sin parpadeo)', () => {
    expect(buildAsideBadges({ ...base, userConsent: undefined })['configuration/notifications']).toBeUndefined()
  })

  it('cuenta las correcciones de venta sin resolver', () => {
    const key = 'finance/corrections'
    expect(buildAsideBadges(base)[key]).toBeUndefined()
    expect(buildAsideBadges({ ...base, pendingCorrections: 1 })[key]).toEqual({ count: 1, tone: 'brand', label: 'corrección pendiente' })
    expect(buildAsideBadges({ ...base, pendingCorrections: 4 })[key]).toEqual({ count: 4, tone: 'brand', label: 'correcciones pendientes' })
  })

  it('no muestra el aviso con el permiso concedido', () => {
    expect(buildAsideBadges(base)['configuration/notifications']).toBeUndefined()
  })

  it('avisa según el permiso: sin decidir o bloqueado en el navegador', () => {
    expect(buildAsideBadges({ ...base, userConsent: 'default' })['configuration/notifications'])
      .toEqual({ dot: true, tone: 'warning', label: 'Notificaciones del dispositivo desactivadas' })
    expect(buildAsideBadges({ ...base, userConsent: 'denied' })['configuration/notifications'])
      .toEqual({ dot: true, tone: 'warning', label: 'Notificaciones bloqueadas en el navegador' })
  })

  it('no avisa sin soporte push o sin permiso de ver la sección', () => {
    expect(buildAsideBadges({ ...base, userConsent: 'denied', pushNotificationSupported: false })['configuration/notifications']).toBeUndefined()
    expect(buildAsideBadges({ ...base, userConsent: 'denied', canSeeNotifications: false })['configuration/notifications']).toBeUndefined()
  })

  it('cuenta los pedidos como recientes (inbox de 24 h), no como nuevos', () => {
    expect(buildAsideBadges({ ...base, countOrders: 1 }).orders).toEqual({ count: 1, tone: 'brand', label: 'pedido reciente' })
    expect(buildAsideBadges({ ...base, countOrders: 3 }).orders).toEqual({ count: 3, tone: 'brand', label: 'pedidos recientes' })
    expect(buildAsideBadges({ ...base, countOrders: 0 }).orders).toBeUndefined()
    expect(buildAsideBadges({ ...base, countOrders: 3, canSeeOrders: false }).orders).toBeUndefined()
  })

  it('cuenta las ventas de hoy', () => {
    expect(buildAsideBadges({ ...base, salesCount: 1 })['sales/daily']).toEqual({ count: 1, tone: 'neutral', label: 'venta hoy' })
    expect(buildAsideBadges({ ...base, salesCount: 2 })['sales/daily']).toEqual({ count: 2, tone: 'neutral', label: 'ventas hoy' })
    expect(buildAsideBadges({ ...base, salesCount: 0 })['sales/daily']).toBeUndefined()
  })
  describe('facturación electrónica', () => {
    const key = 'finance/electronic-invoicing'
    const none = { blocked: 0, rejected: 0, unsent: 0, unsentSince: null, unsentReason: null, deliveryFailed: 0, alerts: [] }

    it('sin módulo, sin permiso o todo en cero no pinta nada', () => {
      for (const fiscal of [undefined, null, none]) {expect(buildAsideBadges({ ...base, fiscal })[key]).toBeUndefined()}
    })
    it('suma lo que alguien debe atender y, sin eso, avisa del rango o del certificado', () => {
      const alerts = [{ code: 'RANGE_EXPIRING', message: 'El rango vence pronto', rule: null }]
      expect(buildAsideBadges({ ...base, fiscal: { ...none, blocked: 1, rejected: 1, unsent: 2, deliveryFailed: 1, alerts } })[key]).toEqual({ count: 5, tone: 'brand', label: 'documentos electrónicos por atender' })
      expect(buildAsideBadges({ ...base, fiscal: { ...none, alerts } })[key]).toEqual({ dot: true, tone: 'warning', label: 'El rango vence pronto' })
    })
  })

  describe('compras', () => {
    const none = { ordersToApprove: 0, ordersToReceive: 0, receiptsToInvoice: 0, invoicesOverdue: 0, invoicesDueSoon: 0 }

    it('sin permiso (null) o sin pendientes no pinta nada', () => {
      const keys = ['purchases/orders', 'purchases/receipts', 'purchases/invoices']
      for (const purchases of [null, none]) {
        const badges = buildAsideBadges({ ...base, purchases })
        keys.forEach(key => expect(badges[key]).toBeUndefined())
      }
    })

    it('órdenes: por aprobar exige atención y tiene prioridad sobre por recibir', () => {
      expect(buildAsideBadges({ ...base, purchases: { ...none, ordersToApprove: 2, ordersToReceive: 5 } })['purchases/orders'])
        .toEqual({ count: 2, tone: 'brand', label: 'órdenes por aprobar' })
      expect(buildAsideBadges({ ...base, purchases: { ...none, ordersToReceive: 1 } })['purchases/orders'])
        .toEqual({ count: 1, tone: 'neutral', label: 'orden por recibir' })
    })

    it('recepciones por facturar', () => {
      expect(buildAsideBadges({ ...base, purchases: { ...none, receiptsToInvoice: 3 } })['purchases/receipts'])
        .toEqual({ count: 3, tone: 'warning', label: 'recepciones por facturar' })
    })

    it('facturas: vencidas antes que por vencer', () => {
      expect(buildAsideBadges({ ...base, purchases: { ...none, invoicesOverdue: 1, invoicesDueSoon: 4 } })['purchases/invoices'])
        .toEqual({ count: 1, tone: 'brand', label: 'factura vencida' })
      expect(buildAsideBadges({ ...base, purchases: { ...none, invoicesDueSoon: 4 } })['purchases/invoices'])
        .toEqual({ count: 4, tone: 'warning', label: 'facturas por vencer' })
    })
  })
})
