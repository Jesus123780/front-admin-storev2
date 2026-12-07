/** Entero >= 0 o null si el texto no es un entero válido. */
/** stock, mínimo y máximo viajan como GraphQL Int (32 bits con signo). */
export const STOCK_MAX = 2_147_483_647

export const parseQuantity = (value: string): number | null => {
  const normalized = value.trim()
  if (!/^\d+$/.test(normalized)) { return null }
  const parsed = Number(normalized)
  return Number.isSafeInteger(parsed) ? parsed : null
}

/** Mínimo sugerido: 20% del stock actual, redondeado hacia arriba (0 si no hay stock). */
export const suggestMinimum = (stock: number): number =>
  stock > 0 ? Math.max(1, Math.ceil(stock * 0.2)) : 0

/**
 * Máximo sugerido: al menos el stock actual y 3 veces el mínimo
 * (deja margen para vender 2 ciclos completos antes de la alerta). Nunca < mínimo + 1 ni < 1.
 */
export const suggestMaximum = (stock: number, minimum: number): number =>
  Math.max(1, stock, minimum * 3, minimum + 1)

export type StockStatus = 'empty' | 'low' | 'exceeded' | 'normal'

export interface StockInsights {
  status: StockStatus
  statusLabel: string
  isLow: boolean
  isOverMax: boolean
  /** Unidades que se pueden vender antes de quedar por debajo del mínimo. */
  sellableBeforeAlert: number
  /** Unidades para llegar al máximo (null sin máximo). */
  toRestock: number | null
  /** Unidades por encima del máximo. */
  overMax: number
  /** Porcentaje del máximo (0-100, null sin máximo). */
  percentOfMax: number | null
}

/** Misma regla que `StockLevel`: bajo = stock < mínimo. */
export const computeStockInsights = (stock: number, minimum: number, maximum: number | null): StockInsights => {
  const hasMax = maximum !== null && maximum > 0
  const isLow = stock > 0 && stock < minimum
  const isOverMax = hasMax && stock > maximum
  const status: StockStatus = stock === 0 ? 'empty' : isLow ? 'low' : isOverMax ? 'exceeded' : 'normal'
  const labels: Record<StockStatus, string> = {
    empty: 'Agotado',
    low: 'Stock bajo',
    exceeded: 'Sobre el máximo',
    normal: 'Disponible'
  }
  return {
    status,
    statusLabel: labels[status],
    isLow,
    isOverMax,
    sellableBeforeAlert: Math.max(0, stock - minimum),
    toRestock: hasMax ? Math.max(0, maximum - stock) : null,
    overMax: hasMax ? Math.max(0, stock - maximum) : 0,
    percentOfMax: hasMax ? Math.min(100, Math.round((stock / maximum) * 100)) : null
  }
}
