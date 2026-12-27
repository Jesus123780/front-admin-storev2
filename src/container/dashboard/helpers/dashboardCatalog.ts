/**
 * Human-readable catalog of the dashboard widgets. The component keys
 * (PascalCase) are technical ids and must never be shown to the user.
 */

export type DashboardWidgetCategory = 'Ventas' | 'Comercio' | 'Clientes' | 'Equipo' | 'Catálogo'

export interface DashboardWidgetInfo {
  title: string
  description: string
  icon: string
  /** El icono acompaña al título del widget en el dashboard. */
  iconInTitle?: boolean
  category: DashboardWidgetCategory
}

/** Order in which the categories are listed. */
export const CATEGORY_ORDER: readonly DashboardWidgetCategory[] = ['Ventas', 'Comercio', 'Clientes', 'Catálogo', 'Equipo']

export const DASHBOARD_WIDGETS: Record<string, DashboardWidgetInfo> = {
  SalesDay: { title: 'Ventas del día', description: 'Total vendido hoy y cuánto ganaste, actualizado al momento.', icon: 'IconSales', category: 'Ventas' },
  Goal: { title: 'Meta de ventas', description: 'Avance de las ventas del día frente a tu meta.', icon: 'IconGauge', iconInTitle: true, category: 'Ventas' },
  ChatStatistic: { title: 'Gráfico de ventas', description: 'Evolución de las ventas y tu mejor periodo.', icon: 'IconChart', category: 'Ventas' },
  SalesByCategory: { title: 'Ventas por categoría', description: 'Cuánto aporta cada categoría a las ventas.', icon: 'IconDonut', category: 'Ventas' },
  Reports: { title: 'Reportes', description: 'Métricas y gráficas de rendimiento del comercio.', icon: 'IconActivity', category: 'Ventas' },
  DishStore: { title: 'Bienvenida', description: 'Saludo con el comercio y la cuenta activa.', icon: 'IconStore', category: 'Comercio' },
  QrCode: { title: 'Código QR', description: 'QR para que tus clientes abran tu tienda.', icon: 'IconQrCode', category: 'Comercio' },
  ScheduleTimings: { title: 'Horarios', description: 'Horarios de atención de tu comercio.', icon: 'IconHorario', category: 'Comercio' },
  TableSeating: { title: 'Mesas', description: 'Mesas creadas y cómo están distribuidas.', icon: 'IconChair', category: 'Comercio' },
  Clients: { title: 'Clientes', description: 'Busca y registra clientes rápidamente.', icon: 'IconPlusUser', category: 'Clientes' },
  WhatsAppDashboard: { title: 'WhatsApp', description: 'Estado de la conexión y centro de mensajes.', icon: 'IconWhatsApp', category: 'Clientes' },
  Categories: { title: 'Categorías', description: 'Accesos rápidos a las categorías de productos.', icon: 'IconCategorie', category: 'Catálogo' },
  TeamStore: { title: 'Equipo', description: 'Personas que trabajan en tu comercio.', icon: 'IconUser', category: 'Equipo' },
  Devices: { title: 'Dispositivos', description: 'Equipos con sesión iniciada en tu cuenta.', icon: 'IconShield', category: 'Equipo' }
}

/** Info for a key, with a readable fallback for widgets not catalogued yet. */
export const widgetInfo = (key: string): DashboardWidgetInfo =>
  DASHBOARD_WIDGETS[key] ?? {
    title: key.replace(/([a-z])([A-Z])/g, '$1 $2'),
    description: 'Componente del dashboard.',
    icon: 'IconGrid',
    category: 'Comercio'
  }

/** Accent-insensitive search text. */
export const normalizeSearch = (value: string): string =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
