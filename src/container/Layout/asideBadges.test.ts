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
})
