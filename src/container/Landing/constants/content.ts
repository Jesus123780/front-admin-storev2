import { BRAND_NAME } from '@/utils/brand'

import type {
  BusinessType,
  FaqItem,
  GettingStartedStep,
  IconCopy,
  NavItem
} from '../types'

export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Funcionalidades', sectionId: 'funcionalidades' },
  { label: 'Soluciones', sectionId: 'soluciones' },
  { label: 'Cómo funciona', sectionId: 'punto-de-venta' },
  { label: 'Primeros pasos', sectionId: 'como-funciona' }
]

/** Capacidades secundarias que existen hoy en el producto. */
export const MORE_CAPABILITIES: readonly IconCopy[] = [
  { icon: 'IconUser', title: 'Clientes', description: 'Registro e historial de compras.' },
  { icon: 'IconChair', title: 'Mesas', description: 'Organiza el salón y sus pedidos.' },
  { icon: 'IconReload', title: 'Devoluciones', description: 'Totales o parciales, con trazabilidad.' },
  { icon: 'IconQrCode', title: 'QR y código de barras', description: 'Escanea para vender más rápido.' },
  { icon: 'IconCategorie', title: 'Categorías', description: 'Catálogo ordenado y fácil de buscar.' },
  { icon: 'IconNotification', title: 'Notificaciones', description: 'Entérate de lo que pasa al instante.' },
  { icon: 'IconStore', title: 'Varios comercios', description: 'Cambia entre tus negocios en segundos.' },
  { icon: 'IconShield', title: 'Roles y permisos', description: 'Acceso por persona y por función.' }
]

export const BUSINESS_TYPES: readonly BusinessType[] = [
  {
    icon: 'IconDinner',
    title: 'Restaurantes',
    description: 'Mesas, pedidos y cocina coordinados con la caja.',
    highlights: ['Mesas', 'Pedidos', 'Cierre de caja']
  },
  {
    icon: 'IconDrink',
    title: 'Cafeterías',
    description: 'Ventas rápidas en mostrador y control de insumos.',
    highlights: ['POS ágil', 'Inventario', 'Clientes']
  },
  {
    icon: 'IconShopping',
    title: 'Tiendas',
    description: 'Catálogo por categorías y lectura de códigos.',
    highlights: ['Código de barras', 'Categorías', 'Stock']
  },
  {
    icon: 'IconBuys',
    title: 'Minimercados',
    description: 'Cientos de referencias con existencias al día.',
    highlights: ['Inventario', 'Escaneo', 'Reportes']
  },
  {
    icon: 'IconBread',
    title: 'Panaderías',
    description: 'Productos del día, ventas rápidas y caja clara.',
    highlights: ['Categorías', 'Caja', 'Ventas diarias']
  },
  {
    icon: 'IconTag',
    title: 'Comercio minorista',
    description: 'Equipo, devoluciones y finanzas bajo control.',
    highlights: ['Empleados', 'Devoluciones', 'Finanzas']
  }
]

/** Alineado con el registro real: /register y el asistente de /merchant. */
export const GETTING_STARTED: readonly GettingStartedStep[] = [
  { title: 'Crea tu cuenta', description: 'Regístrate con tu correo en menos de un minuto.' },
  { title: 'Configura tu comercio', description: 'Datos iniciales, información legal, actividad y ubicación. Puedes retomarlo donde lo dejaste.' },
  { title: 'Registra tus productos', description: 'Crea categorías, precios y existencias de tu catálogo.' },
  { title: 'Invita a tu equipo', description: 'Envía invitaciones y asigna un rol a cada persona.' },
  { title: 'Comienza a vender', description: 'Abre la caja y registra tu primera venta desde el POS.' }
]

export const FAQS: readonly FaqItem[] = [
  {
    question: `¿Cómo creo mi comercio en ${BRAND_NAME}?`,
    answer: 'Crea tu cuenta con tu correo y completa el registro del comercio en cinco pasos: datos iniciales, información legal, actividad económica, ubicación y confirmación. Si sales a mitad del proceso, tu avance queda guardado para que continúes después.'
  },
  {
    question: `¿${BRAND_NAME} sirve solo para restaurantes?`,
    answer: `No. ${BRAND_NAME} está pensado para cualquier comercio que venda productos: restaurantes, cafeterías, tiendas, minimercados, panaderías y negocios minoristas. Las mesas y los pedidos se usan solo si tu negocio los necesita.`
  },
  {
    question: '¿Qué métodos de pago puedo registrar en el punto de venta?',
    answer: 'Al cerrar una venta puedes registrarla como efectivo, tarjeta o transferencia. Cada venta queda asociada a la caja abierta para que el cierre cuadre.'
  },
  {
    question: '¿Puedo controlar qué ve y qué hace cada empleado?',
    answer: 'Sí. Invitas a cada persona a tu comercio y le asignas un rol. Los permisos del rol definen a qué secciones puede entrar, así cada empleado accede solo a lo que autorizas.'
  },
  {
    question: '¿Cómo funciona el inventario?',
    answer: 'Cada producto lleva su existencia. Las ventas y devoluciones actualizan el stock y puedes consultar qué referencias se están agotando.'
  },
  {
    question: '¿Puedo registrar devoluciones?',
    answer: 'Sí, totales o parciales. La devolución queda registrada en el historial financiero junto a la venta original.'
  },
  {
    question: '¿Puedo usar un lector de códigos?',
    answer: `Sí. ${BRAND_NAME} permite escanear códigos de barras y códigos QR para encontrar productos más rápido al vender.`
  },
  {
    question: '¿Puedo administrar varios comercios con la misma cuenta?',
    answer: 'Sí. Desde tu cuenta puedes cambiar entre los comercios a los que perteneces sin cerrar sesión.'
  }
]
