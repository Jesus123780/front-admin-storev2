import type { GoodsReceiptSort } from 'npm-pkg-hook'

import { EMPTY_FILTERS, type ReceiptFilters } from './receipt-format'

/**
 * Estado de la vista de recepciones que sobrevive a ir a una factura, una orden o al kardex y volver.
 * Vive en sessionStorage (se pierde al cerrar la pestaña) y por comercio: otro comercio no hereda filtros.
 */
export interface SavedReceiptsView {
  filters: ReceiptFilters
  supplier: { id: string, label: string } | null
  sort: { sort: GoodsReceiptSort, direction: 'ASC' | 'DESC' }
  page: number
}

const PREFIX = 'purchases.receipts.view.v1:'
const SORTS: readonly GoodsReceiptSort[] = ['NUMBER', 'DATE', 'COST']
const DAY = /^\d{4}-\d{2}-\d{2}$/

export const receiptsViewKey = (storeId: string): string => `${PREFIX}${storeId}`

const text = (value: unknown): string | null => typeof value === 'string' && value.trim() !== '' ? value : null
const day = (value: unknown): string | null => typeof value === 'string' && DAY.test(value) ? value : null

/**
 * Lee y valida el estado guardado; cualquier dato inválido vuelve a su valor por defecto.
 * @param raw contenido de sessionStorage
 * @returns estado válido o null
 */
export const parseReceiptsView = (raw: string | null): SavedReceiptsView | null => {
  if (!raw) {return null}
  let data: Record<string, unknown>
  try { data = JSON.parse(raw) as Record<string, unknown> } catch { return null }
  if (typeof data !== 'object' || data === null) {return null}
  const f = (data.filters ?? {}) as Record<string, unknown>
  const status = f.status === 'POSTED' || f.status === 'REVERSED' ? f.status : null
  const from = day(f.from)
  const to = day(f.to)
  const validRange = from !== null && to !== null && from <= to
  const filters: ReceiptFilters = {
    ...EMPTY_FILTERS,
    status,
    search: typeof f.search === 'string' ? f.search.trim().slice(0, 120) : '',
    supplierId: text(f.supplierId),
    from: validRange ? from : null,
    to: validRange ? to : null,
    // Regla del backend: una recepción revertida no tiene unidades por facturar.
    pendingInvoice: f.pendingInvoice === true && status !== 'REVERSED'
  }
  const s = (data.supplier ?? null) as Record<string, unknown> | null
  const supplierId = s ? text(s.id) : null
  const supplier = supplierId && supplierId === filters.supplierId ? { id: supplierId, label: text(s?.label) ?? '' } : null
  if (!supplier) {filters.supplierId = null}
  const o = (data.sort ?? {}) as Record<string, unknown>
  const sort = {
    sort: SORTS.includes(o.sort as GoodsReceiptSort) ? o.sort as GoodsReceiptSort : 'NUMBER' as const,
    direction: o.direction === 'ASC' ? 'ASC' as const : 'DESC' as const
  }
  const page = Number.isInteger(data.page) && (data.page as number) >= 1 ? data.page as number : 1
  return { filters, supplier, sort, page }
}

export const readReceiptsView = (storeId: string): SavedReceiptsView | null => {
  try { return parseReceiptsView(window.sessionStorage.getItem(receiptsViewKey(storeId))) } catch { return null }
}

export const writeReceiptsView = (storeId: string, view: SavedReceiptsView): void => {
  try { window.sessionStorage.setItem(receiptsViewKey(storeId), JSON.stringify(view)) } catch { /* Sin almacenamiento la vista solo no recuerda los filtros. */ }
}
