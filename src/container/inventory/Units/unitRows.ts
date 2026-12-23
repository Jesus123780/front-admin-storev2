import type { InventoryProduct, InventoryUnitKind } from '@/container/product/list/inventory'
import type { StockStatus } from '@/container/product/list/stock'

/** Fila de `getManagedUnitsInStock.data` (producto o complemento). */
export interface ManagedUnit {
  id: string
  kind: InventoryUnitKind
  name?: string | null
  stock?: number | null
  price?: number | null
  minStock?: number | null
  stockStatus?: StockStatus | null
  active?: boolean | null
  image?: string | null
  updatedAt?: string | null
  ownerId?: string | null
  ownerName?: string | null
  reservedStock?: number | null
  blockedStock?: number | null
  availableStock?: number | null
  shortageStock?: number | null
  /** Solo productos: la fila completa de ProductFood. */
  product?: InventoryProduct | null
}

/** Fila de la tabla de Existencias: forma de ProductFood más el tipo de unidad. */
export type UnitInventoryRow = InventoryProduct & {
  kind: InventoryUnitKind
  /** Id original (pId o exPid). */
  unitId: string
  /** Complementos: producto dueño. */
  ownerId?: string | null
  ownerName?: string | null
}

/** Clave compuesta: un producto y un complemento pueden compartir id. */
export const unitRowKey = (row: Pick<UnitInventoryRow, 'kind' | 'unitId'>): string => `${row.kind}:${row.unitId}`

/**
 * Normaliza una unidad a la forma de la tabla compartida.
 * - Producto: la fila de ProductFood tal cual (misma que el listado general).
 * - Complemento: solo lo que tiene; lo que no aplica queda `undefined`
 *   (la celda muestra «—») para no inventar categoría, códigos, ventas ni horario.
 */
export const toUnitInventoryRow = (unit: ManagedUnit): UnitInventoryRow => {
  const shared = {
    kind: unit.kind,
    unitId: unit.id,
    ownerId: unit.ownerId ?? null,
    ownerName: unit.ownerName ?? null
  }
  if (unit.kind === 'PRODUCT' && unit.product) {
    return { ...unit.product, ...shared }
  }
  return {
    ...shared,
    pId: unit.id,
    pName: unit.name ?? '',
    ProImage: unit.image ?? null,
    ProPrice: unit.price ?? null,
    stock: unit.stock ?? null,
    // Solo llegan unidades con control de inventario.
    manageStock: true,
    // 0 = sin mínimo propio: aplica el umbral de stock bajo de la tienda (misma regla del backend).
    minStock: unit.minStock ?? null,
    stockStatus: unit.stockStatus ?? null,
    reservedStock: unit.reservedStock ?? null,
    blockedStock: unit.blockedStock ?? null,
    availableStock: unit.availableStock ?? null,
    shortageStock: unit.shortageStock ?? null,
    updatedAt: unit.updatedAt ?? null
  }
}
