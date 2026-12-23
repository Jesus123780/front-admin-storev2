export type LotOrigin = 'PRODUCTION' | 'PURCHASE' | 'OPENING' | 'COUNT' | 'RETURN' | 'LEGACY'

export interface LotUse {
  lotId: string
  origin: LotOrigin
  qty: number
  lotCode: string | null
  receivedAt: string
  supplierName: string | null
}

export interface InventoryLot {
  id: string
  origin: LotOrigin
  qtyInitial: number
  qtyOnHand: number
  blockedQty: number
  blockReason: string | null
  reservedQty: number
  availableQty: number
  unitCost: string | null
  costStatus: 'PENDING' | 'FINAL' | 'KNOWN' | 'UNKNOWN' | null
  lotCode: string | null
  expiresAt: string | null
  expired: boolean
  receivedAt: string
  supplierId?: string | null
  supplierName: string | null
  documentLabel: string | null
}

export interface InventoryLotsView {
  ready: boolean
  managed: boolean
  onHand: number
  own: number
  supplier: number
  other: number
  blocked: number
  reserved: number
  hasMore: boolean
  lots: InventoryLot[]
}

const LABELS: Record<LotOrigin, string> = {
  PRODUCTION: 'Preparado por ti',
  PURCHASE: 'Comprado a un proveedor',
  OPENING: 'Inventario inicial',
  COUNT: 'Sobrante de conteo',
  RETURN: 'Devolución de un cliente',
  LEGACY: 'Sin origen registrado'
}

export const originLabel = (origin: string): string => LABELS[origin as LotOrigin] ?? 'Otro origen'

/** «Comprado a Distribuidora Andina» cuando se conoce el proveedor. */
export const lotTitle = (lot: { origin: string, supplierName: string | null }): string =>
  lot.origin === 'PURCHASE' && lot.supplierName ? `Comprado a ${lot.supplierName}` : originLabel(lot.origin)

export const unitsText = (units: number): string => (units === 1 ? '1 unidad' : `${units} unidades`)

/** De qué lotes salió o a cuáles volvió un movimiento, en una línea. */
export const lotsText = (lots: readonly LotUse[]): string =>
  lots.map(lot => `${Math.abs(lot.qty)} ${lotTitle(lot).toLowerCase().replace(/^comprado a (?!un proveedor)(.*)$/, () => `de ${lot.supplierName ?? ''}`)}`).join(' · ')

export interface LotChoice { value: string, label: string, detail: string, units: number }
export interface OriginChoice { value: string, label: string, icon: string, units: number, lots: LotChoice[] }

/** Orígenes que se pueden elegir al vender, con sus unidades libres. `value` es lo que entiende el servidor. */
export const originChoices = (lots: readonly InventoryLot[], formatDate: (value: string) => string): OriginChoice[] => {
  const groups = new Map<string, OriginChoice>()
  for (const lot of lots) {
    const [value, label, icon] = lot.origin === 'PRODUCTION'
      ? ['GROUP:OWN', 'Preparado por ti', 'IconCookingPot']
      : lot.origin === 'PURCHASE'
        ? lot.supplierId ? [`SUPPLIER:${lot.supplierId}`, lotTitle(lot), 'IconSupplier'] : ['GROUP:SUPPLIER', 'Comprado a un proveedor', 'IconSupplier']
        : ['GROUP:OTHER', 'Otras existencias', 'IconBox']
    const group = groups.get(value) ?? { value, label, icon, units: 0, lots: [] }
    const detail = [
      lot.origin === 'LEGACY' ? 'Sin origen registrado' : value === 'GROUP:OTHER' ? originLabel(lot.origin) : '',
      lot.origin === 'LEGACY' ? '' : formatDate(lot.receivedAt), lot.lotCode ? `lote ${lot.lotCode}` : '', lot.expiresAt ? `vence ${formatDate(`${lot.expiresAt}T12:00:00`)}` : ''
    ].filter(Boolean).join(' · ')
    group.units += lot.availableQty
    if (lot.availableQty > 0) { group.lots.push({ value: `LOT:${lot.id}`, label: `${label}, ${detail}`, detail, units: lot.availableQty }) }
    groups.set(value, group)
  }
  return [...groups.values()]
}
