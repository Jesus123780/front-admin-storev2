import type { StatusTone } from 'pkg-components'

import { type StockStatus, stockStatusOf } from './stock'

/**
 * Fila del listado de inventario con la forma de ProductFood. Es el contrato de
 * las celdas compartidas (listado de productos y Existencias).
 *
 * Convención para datos que no aplican a un tipo de unidad (p. ej. complementos):
 * `undefined` = no aplica (la celda muestra «—»); `null` = aplica pero está vacío.
 */
export interface InventoryProduct {
  pId: string
  pName: string
  pCode?: string | null
  ProBarCode?: string | null
  ProImage?: string | null
  ProPrice?: number | null
  ProDescuento?: number | null
  ProDescription?: string | null
  vat?: number | null
  taxPreview?: { code: string, label: string } | null
  measureUnit?: string | null
  stock?: number | null
  manageStock?: boolean | null
  minStock?: number | null
  maxStock?: number | null
  stockStatus?: StockStatus | null
  /** Comprometido en cuentas abiertas de mesa (tiempo real vía useInventoryAvailability). */
  reservedStock?: number | null
  blockedStock?: number | null
  /** max(0, stock − reservado): lo que aún se puede vender. */
  availableStock?: number | null
  /** max(0, reservado − stock): comprometido por encima de lo físico. */
  shortageStock?: number | null
  carProId?: string | null
  pState?: number | null
  createdAt?: string | null
  updatedAt?: string | null
  ProOutstanding?: number | null
  ProDelivery?: number | null
  ValueDelivery?: number | null
  getOneTags?: { nameTag?: string | null } | null
  /** Unidades vendidas netas (pedidos concluidos − devoluciones). */
  totalSold?: number | null
  /** Adicionales activos (extras + opcionales). */
  extrasCount?: number | null
  getAllAvailableProduct?: Array<{ dayAvailable?: number | null, startDate?: string | null, endDate?: string | null }> | null
}

/** Tipo de unidad de inventario (mismo discriminador que el backend). */
export type InventoryUnitKind = 'PRODUCT' | 'EXTRA'

export type InventoryColumnId =
  | 'product' | 'code' | 'category' | 'price' | 'sold' | 'info'
  | 'value' | 'stock' | 'status' | 'updated' | 'actions'

export interface InventoryColumn {
  id: InventoryColumnId
  /** Campo de la fila por el que ordena Table (con `sortable`). Por defecto, el id. */
  key: string
  name: string
  width?: string
  minWidth?: number
  justify?: 'flex-start' | 'flex-end' | 'center'
  sortable?: boolean
  draggable?: boolean
  resizable?: boolean
  arrow?: boolean
}

const BASE_COLUMNS: InventoryColumn[] = [
  { id: 'product', key: 'product', name: 'Producto', width: '2.4fr', minWidth: 240 },
  { id: 'code', key: 'code', name: 'Código', width: '1.5fr', minWidth: 150 },
  { id: 'category', key: 'category', name: 'Categoría', width: '1fr', minWidth: 130 },
  { id: 'price', key: 'price', name: 'Precio', width: '1fr', minWidth: 130, justify: 'flex-end' },
  { id: 'sold', key: 'sold', name: 'Vendidas', width: '0.8fr', minWidth: 100, justify: 'flex-end' },
  { id: 'info', key: 'info', name: 'Detalles', width: '1.4fr', minWidth: 190 },
  { id: 'value', key: 'value', name: 'Valor en stock', width: '1fr', minWidth: 170, justify: 'flex-end' },
  { id: 'stock', key: 'stock', name: 'Existencias', width: '1.8fr', minWidth: 220 },
  { id: 'status', key: 'status', name: 'Stock', width: '0.9fr', minWidth: 120 },
  { id: 'updated', key: 'updated', name: 'Actualizado', width: '0.9fr', minWidth: 140 },
  { id: 'actions', key: 'actions', name: 'Acciones', width: '168px', minWidth: 168, justify: 'center' }
]

/**
 * Columnas del listado de inventario, en el orden canónico. Cada pantalla elige
 * cuáles mostrar y puede ajustar alguna (p. ej. el ancho de Acciones).
 * Columnas fijas: sin ordenar, arrastrar ni redimensionar.
 */
export const inventoryColumns = (
  ids: readonly InventoryColumnId[] = BASE_COLUMNS.map(column => column.id),
  overrides: Partial<Record<InventoryColumnId, Partial<Omit<InventoryColumn, 'id'>>>> = {}
): InventoryColumn[] => {
  const selected = new Set(ids)
  return BASE_COLUMNS
    .filter(column => selected.has(column.id))
    .map(column => ({ sortable: false, draggable: false, resizable: false, arrow: false, ...column, ...overrides[column.id] }))
}

export const STATUS_INFO: Record<StockStatus, { label: string, tone: StatusTone }> = {
  AVAILABLE: { label: 'Disponible', tone: 'success' },
  LOW_STOCK: { label: 'Stock bajo', tone: 'pending' },
  OUT_OF_STOCK: { label: 'Agotado', tone: 'failed' },
  OVERSTOCK: { label: 'Sobre stock', tone: 'progress' },
  UNMANAGED: { label: 'Sin control', tone: 'expired' }
}

export const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {return null}
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Valor del inventario de una unidad: precio × unidades (0 si no lleva stock). */
export const stockValue = (product: InventoryProduct): number => {
  const price = toNumber(product.ProPrice) ?? 0
  const stock = Math.max(0, toNumber(product.stock) ?? 0)
  return price * stock
}

/** Valor por defecto de "Umbral de stock bajo" (Configuración › Inventario). */
export const DEFAULT_LOW_STOCK_THRESHOLD = 5

/** Mínimo con el que una unidad entra en "stock bajo": el suyo (> 0) o el umbral de la tienda. */
export const effectiveMin = (product: InventoryProduct, threshold: number): number => {
  const own = toNumber(product.minStock)
  return own !== null && own > 0 ? own : threshold
}

/**
 * Estado de inventario sobre lo VENDIBLE en tiempo real (físico − comprometido en mesas;
 * ver stockStatusOf). `stockStatus` del backend solo es respaldo cuando la fila no trae
 * `availableStock`. Difiere a propósito de reportes/alertas del backend, que miden lo físico.
 */
export const statusOf = (product: InventoryProduct, threshold: number = DEFAULT_LOW_STOCK_THRESHOLD): StockStatus =>
  stockStatusOf(product, effectiveMin(product, threshold))

const RELATIVE = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })

export const relativeTime = (value?: string | null): string => {
  if (!value) {return '—'}
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {return '—'}
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]
  ]
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {return RELATIVE.format(Math.round(seconds / size), unit)}
  }
  return 'hace un momento'
}
