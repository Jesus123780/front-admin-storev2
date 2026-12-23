import { parseQuantity, STOCK_MAX } from '../create/StockSettings/stockMath'

export interface StockLimitsForm {
  minStock?: number | string | null
  maxStock?: number | string | null
}

const text = (value: number | string | null | undefined): string => `${value ?? ''}`.trim()

/** Primer problema del mínimo o el máximo, o null. Vacío = sin alerta / sin máximo. */
export const stockLimitsProblem = ({ minStock, maxStock }: StockLimitsForm): { field: 'minStock' | 'maxStock', message: string } | null => {
  const minimum = text(minStock) === '' ? 0 : parseQuantity(text(minStock))
  if (minimum === null || minimum > STOCK_MAX) {return { field: 'minStock', message: 'El stock mínimo debe ser un número entero, 0 o más.' }}
  if (text(maxStock) === '') {return null}
  const maximum = parseQuantity(text(maxStock))
  if (maximum === null || maximum < 1 || maximum > STOCK_MAX) {return { field: 'maxStock', message: 'El máximo debe ser un número entero mayor que 0.' }}
  return maximum < minimum ? { field: 'maxStock', message: `El máximo debe ser al menos ${minimum}, tu stock mínimo.` } : null
}

/** Campos para `editProductFoods`; `maxStock: null` quita el máximo. */
export const buildStockLimits = ({ minStock, maxStock }: StockLimitsForm): { minStock: number, maxStock: number | null } => ({
  minStock: text(minStock) === '' ? 0 : Number(text(minStock)),
  maxStock: text(maxStock) === '' ? null : Number(text(maxStock))
})
