import type { InventoryEntryContext, InventoryUnitType, ProductSupplyType } from 'npm-pkg-hook'
import { formatExactMoney, type StockEntryOrigin } from 'pkg-components'

import { ALREADY_OWNED_HELP } from '../supply-type/alreadyOwned'

/** PURCHASE y REFUND se registran en su propia pantalla; las demás, en el panel. */
export type StockOriginId = 'PURCHASE' | 'REFUND' | 'COUNT' | 'OPENING' | 'PRODUCTION'

export interface StockEntryPermissions {
  purchase: boolean
  refund: boolean
  count: boolean
  opening: boolean
  production: boolean
}

type OriginContext = Pick<InventoryEntryContext, 'averageCost' | 'uncostedUnits' | 'hasRecipe'>

const ORDER: Record<ProductSupplyType, readonly StockOriginId[]> = {
  // Lo comprado no se prepara: ofrecerlo cargaba unidades sin costo.
  PURCHASED: ['PURCHASE', 'OPENING', 'COUNT', 'REFUND'],
  PREPARED: ['PRODUCTION', 'COUNT', 'OPENING', 'REFUND', 'PURCHASE']
}
/** Sin tipo no se descarta nada. */
const ANY_TYPE: readonly StockOriginId[] = ['PURCHASE', 'OPENING', 'COUNT', 'REFUND', 'PRODUCTION']

const money = (value: string): string => formatExactMoney(value, { hideZeroCents: true })

/**
 * Orígenes que se ofrecen, en el orden que corresponde al tipo de producto. El tipo ordena y sugiere;
 * solo quita «Las preparé» de lo comprado. Lo que el usuario no puede registrar o no aplica a la unidad no aparece (el servidor vuelve a validarlo).
 */
export const buildOrigins = (
  { averageCost, uncostedUnits, hasRecipe }: OriginContext,
  supplyType: ProductSupplyType | null,
  permissions: StockEntryPermissions
): StockEntryOrigin[] => {
  const average = averageCost === null ? null : money(averageCost)
  // Con unidades sin costo, el panel lo pide antes a quien puede registrarlo.
  const costAbove = uncostedUnits > 0 && permissions.opening
  const countAlternatives = average !== null || costAbove
    ? []
    : [
      supplyType === 'PREPARED'
        ? permissions.production && !hasRecipe && uncostedUnits === 0 && { id: 'PRODUCTION', label: 'Las preparé' }
        : permissions.purchase && { id: 'PURCHASE', label: 'Las compré' },
      permissions.opening && { id: 'OPENING', label: 'Ya las tenía al empezar' }
    ].filter((option): option is { id: string, label: string } => Boolean(option))
  const available: Record<StockOriginId, StockEntryOrigin | null> = {
    PURCHASE: permissions.purchase ? {
      id: 'PURCHASE',
      kind: 'link',
      icon: 'IconInvoice',
      title: 'Las compré',
      description: 'A un proveedor, con o sin factura electrónica.',
      actionLabel: 'Registrar la compra',
      effect: `Se abre la compra con este producto ya puesto. Al registrarla suben las unidades, su costo y lo que le debes al proveedor.${uncostedUnits > 0 ? ' Antes hay que indicar el costo de las que ya tienes.' : ''}`
    } : null,
    COUNT: permissions.count ? {
      id: 'COUNT',
      icon: 'IconInventory',
      title: 'Las encontré al contar',
      description: 'Había más de las que decía el sistema.',
      note: 'required',
      notePlaceholder: 'Ej. Conteo del cierre',
      effect: average === null
        ? costAbove
          ? 'Guarda arriba el costo de las que ya tienes y estas entrarán con ese mismo costo. Si no, entran sin costo.'
          : 'Este producto aún no tiene costo. Si sigues, entran sin costo: no verás su ganancia y habrá que indicarlo antes de la próxima compra.'
        : `Entran al costo promedio actual (${average} cada una) y quedan como sobrante de inventario.`,
      ...(countAlternatives.length > 0 ? { alternativesLabel: '¿Es alguna de estas? Así quedan con su costo:', alternatives: countAlternatives } : {})
    } : null,
    // Solo mientras no haya costo: después, una apertura cambiaría un valor ya registrado.
    OPENING: permissions.opening && averageCost === null ? {
      id: 'OPENING',
      icon: 'IconStockValuation',
      title: 'Ya las tenía al empezar',
      description: 'Ya estaban pagadas antes de usar el sistema.',
      cost: 'required',
      effect: uncostedUnits > 0
        ? `${ALREADY_OWNED_HELP} El costo se aplica también a ${uncostedUnits === 1 ? 'la unidad que ya tienes' : `las ${uncostedUnits} unidades que ya tienes`} sin costo.`
        : ALREADY_OWNED_HELP
    } : null,
    PRODUCTION: permissions.production && !hasRecipe ? {
      id: 'PRODUCTION',
      icon: 'IconCookingPot',
      title: 'Las preparé',
      description: 'Las hizo el negocio, por tandas.',
      // Con unidades sin costo no se puede mezclar un costo nuevo: el servidor lo rechaza.
      cost: uncostedUnits > 0 ? undefined : 'optional',
      costHint: average === null ? 'Lo que te cuesta hacer una. Si lo dejas vacío, entran sin costo.' : `Lo que te cuesta hacer una. Si lo dejas vacío, se usa el promedio (${average}).`,
      effect: uncostedUnits > 0 ? (costAbove ? 'Guarda arriba el costo de las que ya tienes para que estas también lo tengan.' : 'Entran sin costo, como las que ya tienes.') : 'No se pide proveedor ni queda ninguna deuda.'
    } : null,
    REFUND: permissions.refund ? {
      id: 'REFUND',
      kind: 'link',
      icon: 'IconRefund',
      title: 'Me las devolvió un cliente',
      description: 'Vuelven de una venta.',
      actionLabel: 'Ir a devoluciones',
      effect: 'Se registran desde la venta: así también se corrige el dinero y vuelven con el costo con que salieron.'
    } : null
  }
  return (supplyType === null ? ANY_TYPE : ORDER[supplyType]).flatMap(id => available[id] ?? [])
}

/** Con el tipo conocido se marca su origen habitual; sin él, el usuario elige. */
export const defaultOriginOf = (origins: readonly StockEntryOrigin[], supplyType: ProductSupplyType | null): string | null => {
  const usual: StockOriginId | null = supplyType === 'PREPARED' ? 'PRODUCTION' : supplyType === 'PURCHASED' ? 'PURCHASE' : null
  return origins.some(origin => origin.id === usual) ? usual : null
}

/** Selección que lee el formulario de compra directa (`/purchases/invoices?catalog=1`). */
export const purchasePrefill = (unit: { unitType: InventoryUnitType, unitId: string, name: string }): string => JSON.stringify({ flow: 'DIRECT', unit })
