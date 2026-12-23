/**
 * Existencias del listado en tiempo real.
 *
 * `stock` es lo físico; `reservedStock` lo comprometido en cuentas abiertas de mesa y
 * `availableStock` = max(0, stock − reservado), lo que aún se puede vender. La
 * suscripción `useInventoryAvailability` (Layout) actualiza esos tres campos en la
 * caché de Apollo, así que el listado los lee siempre al día.
 */

export type StockStatus = 'UNMANAGED' | 'OUT_OF_STOCK' | 'LOW_STOCK' | 'AVAILABLE' | 'OVERSTOCK'

export interface StockSnapshot {
  stock?: number | null
  manageStock?: boolean | null
  reservedStock?: number | null
  /** Parte de `reservedStock` apartada por daño o vencimiento. */
  blockedStock?: number | null
  availableStock?: number | null
  shortageStock?: number | null
  maxStock?: number | null
  stockStatus?: StockStatus | null
}

const toCount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {return null}
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Unidades comprometidas en mesas (0 si el backend no las informa). */
export const reservedOf = (product: StockSnapshot): number => Math.max(0, toCount(product.reservedStock) ?? 0)

/** Unidades apartadas por daño o vencimiento: ninguna cuenta las espera. */
export const setAsideOf = (product: StockSnapshot): number => Math.min(reservedOf(product), Math.max(0, toCount(product.blockedStock) ?? 0))

/** Unidades que esperan las cuentas abiertas y los pedidos en espera. */
export const orderedOf = (product: StockSnapshot): number => reservedOf(product) - setAsideOf(product)

/** Unidades comprometidas por encima de lo físico (faltante). */
export const shortageOf = (product: StockSnapshot): number => Math.max(0, toCount(product.shortageStock) ?? 0)

/**
 * Unidades que aún se pueden vender: `availableStock` cuando llega; si no,
 * físico − reservado (nunca negativo).
 */
export const sellableOf = (product: StockSnapshot): number => {
  const available = toCount(product.availableStock)
  if (available !== null) {return Math.max(0, available)}
  return Math.max(0, (toCount(product.stock) ?? 0) - reservedOf(product))
}

/**
 * Estado de inventario sobre lo VENDIBLE, para que reaccione en vivo a reservas y
 * liberaciones de mesa. `stockStatus` del backend (calculado sobre lo físico y que la
 * suscripción no actualiza) solo se usa cuando no hay disponibilidad en la fila.
 * Sobre-stock se mide contra lo físico: lo reservado sigue ocupando el almacén.
 */
export const stockStatusOf = (product: StockSnapshot, min: number): StockStatus => {
  if (product.manageStock === false) {return 'UNMANAGED'}
  if (toCount(product.availableStock) === null && product.stockStatus) {return product.stockStatus}
  const sellable = sellableOf(product)
  const max = toCount(product.maxStock)
  if (sellable <= 0) {return 'OUT_OF_STOCK'}
  if (sellable <= min) {return 'LOW_STOCK'}
  if (max !== null && max > 0 && (toCount(product.stock) ?? 0) > max) {return 'OVERSTOCK'}
  return 'AVAILABLE'
}

/**
 * El producto controla existencias: solo `false` lo desactiva (null/undefined = gestionado), mismo criterio que
 * `stockStatusOf` y que el servidor (`isStockManaged`). Sin producto cargado aún, false.
 */
export const managesStock = (product: { manageStock?: boolean | null } | null | undefined): boolean =>
  Boolean(product) && product?.manageStock !== false
