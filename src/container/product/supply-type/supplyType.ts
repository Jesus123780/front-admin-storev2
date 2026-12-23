import type { ProductSupplyType } from 'npm-pkg-hook'
import type { OptionCard } from 'pkg-components'

export type { ProductSupplyType }

export const SUPPLY_TYPE_LABEL = '¿Cómo consigues este producto?'

/** Cómo consigue el negocio el producto. Ordena las opciones al subir existencias; no bloquea ninguna. */
export const SUPPLY_TYPE_OPTIONS: ReadonlyArray<OptionCard<ProductSupplyType>> = [
  { value: 'PREPARED', title: 'Preparado', description: 'Lo hace tu negocio, como almuerzos, pizzas y tortas.', icon: 'IconCookingPot' },
  { value: 'PURCHASED', title: 'Comprado a un proveedor', description: 'Ya viene listo para vender, como gaseosas y chocolates.', icon: 'IconBarcodeScan' }
]

/** Cómo se vende lo preparado: decide si se controlan unidades (`manageStock`). */
export type PreparationMode = 'ON_DEMAND' | 'BATCH'
export const PREPARATION_LABEL = '¿Cuándo lo preparas?'
export const PREPARATION_OPTIONS: ReadonlyArray<OptionCard<PreparationMode>> = [
  { value: 'ON_DEMAND', title: 'Al momento', description: 'Cuando lo piden. No llevas la cuenta de unidades; con receta, la venta descuenta los ingredientes.', icon: 'IconDinner' },
  { value: 'BATCH', title: 'Por tandas', description: 'Haces varias y las vas vendiendo. Llevas la cuenta de cuántas quedan.', icon: 'IconBoxes' }
]

export const toSupplyType = (value: unknown): ProductSupplyType | null => value === 'PREPARED' || value === 'PURCHASED' ? value : null
