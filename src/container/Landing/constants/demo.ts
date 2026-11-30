/**
 * Datos ficticios SOLO para las ilustraciones de la landing pública.
 * No provienen del backend ni representan comercios, empleados o clientes reales.
 */
import type {
 DemoLine, DemoMovement, DemoProduct 
} from '../types'

export const DEMO_LABEL = 'Datos de demostración'

export const DEMO_STORE_NAME = 'Café Aurora'

export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  { name: 'Capuchino', price: '$8.500', icon: 'IconDrink' },
  { name: 'Croissant', price: '$6.000', icon: 'IconBread' },
  { name: 'Sándwich', price: '$14.000', icon: 'IconSandwich' },
  { name: 'Waffle', price: '$11.500', icon: 'IconPancake' },
  { name: 'Sopa del día', price: '$16.000', icon: 'IconSoup' },
  { name: 'Donut', price: '$4.500', icon: 'IconDonut' }
]

export const DEMO_CART: readonly DemoLine[] = [
  { name: 'Capuchino', quantity: 2, amount: '$17.000' },
  { name: 'Croissant', quantity: 1, amount: '$6.000' },
  { name: 'Sándwich', quantity: 1, amount: '$14.000' }
]

export const DEMO_CART_TOTAL = '$37.000'

export const DEMO_PAYMENT_METHODS = ['Efectivo', 'Tarjeta', 'Transferencia'] as const

export const DEMO_KPIS = [
  { label: 'Ventas de hoy', value: '$1.284.500', trend: '+12%' },
  { label: 'Tickets', value: '86', trend: '+8%' },
  { label: 'Ticket promedio', value: '$14.936', trend: '+3%' }
] as const

/** Alturas relativas (0-100) de las barras de ventas por hora. */
export const DEMO_SALES_BARS: readonly number[] = [28, 42, 36, 58, 74, 62, 88, 70, 54, 66, 80, 94]

export const DEMO_MOVEMENTS: readonly DemoMovement[] = [
  { label: 'Apertura de caja', detail: '07:00 · Turno mañana', amount: '$200.000', kind: 'in' },
  { label: 'Venta #1042', detail: '09:14 · Tarjeta', amount: '$37.000', kind: 'in' },
  { label: 'Devolución parcial', detail: '10:02 · Venta #1031', amount: '$6.000', kind: 'out' },
  { label: 'Pago a proveedor', detail: '11:30 · Efectivo', amount: '$85.000', kind: 'out' },
  { label: 'Venta #1057', detail: '12:48 · Transferencia', amount: '$52.500', kind: 'in' }
]

export const DEMO_STOCK = [
  { name: 'Café en grano', level: 82 },
  { name: 'Leche entera', level: 46 },
  { name: 'Croissants', level: 14 }
] as const

export const DEMO_ORDERS = [
  { id: '#2081', status: 'Nuevo' },
  { id: '#2079', status: 'En preparación' },
  { id: '#2074', status: 'Listo' }
] as const

export const DEMO_TEAM = [
  { initials: 'LM', name: 'Laura M.', role: 'Administradora', access: ['Ventas', 'Finanzas', 'Inventario', 'Equipo'] },
  { initials: 'JR', name: 'Julián R.', role: 'Cajero', access: ['Ventas', 'Caja'] },
  { initials: 'SP', name: 'Sofía P.', role: 'Bodega', access: ['Inventario', 'Productos'] }
] as const

export const DEMO_PERMISSIONS = ['Ventas', 'Caja', 'Inventario', 'Finanzas', 'Productos', 'Equipo'] as const

export const DEMO_REPORT_SPLIT = [
  { label: 'Efectivo', share: 46 },
  { label: 'Tarjeta', share: 34 },
  { label: 'Transferencia', share: 20 }
] as const
