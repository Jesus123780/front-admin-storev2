/**
 * Los dos caminos de creación: lo que prepara el negocio y lo que se compra a un proveedor.
 * Funciones puras: el formulario solo pinta y ejecuta lo que se decide aquí.
 */
import type { InventoryEntryInput, InventoryEntryOrigin, InventoryEntryResult, ProductSupplyType } from 'npm-pkg-hook'
import { type OptionCard, parseEntryCost } from 'pkg-components'

/** Unidades que ya hay de un producto comprado, al crearlo. */
export type InitialUnits = 'BOUGHT' | 'HAD' | 'NONE'

export const INITIAL_UNITS_LABEL = '¿Ya tienes unidades?'

const INITIAL_UNITS: Record<InitialUnits, OptionCard<InitialUnits>> = {
  BOUGHT: { value: 'BOUGHT', title: 'Las acabo de comprar', description: 'Al terminar se abre la factura: ahí eliges el proveedor, la cantidad y el costo.', icon: 'IconInvoice' },
  HAD: { value: 'HAD', title: 'Ya las tenía', description: 'Estaban antes de usar el sistema. Sin proveedor ni deuda.', icon: 'IconStockValuation' },
  NONE: { value: 'NONE', title: 'Todavía no', description: 'Queda en 0 hasta que registres una compra.', icon: 'IconBox' }
}

export interface InitialUnitsPermissions {
  /** Registrar una compra directa. */
  purchase: boolean
  /** Registrar inventario inicial con costo. */
  opening: boolean
}

export const initialUnitsOptions = ({ purchase, opening }: InitialUnitsPermissions): Array<OptionCard<InitialUnits>> =>
  [purchase && INITIAL_UNITS.BOUGHT, opening && INITIAL_UNITS.HAD, INITIAL_UNITS.NONE].filter((option): option is OptionCard<InitialUnits> => Boolean(option))

/** Al crear algo comprado se pregunta si ya hay unidades a quien puede comprarlas o abrir su inventario. */
export const asksInitialUnits = ({ purchase, opening }: InitialUnitsPermissions): boolean => purchase || opening

/** Respuesta vigente: la que el usuario no puede registrar cuenta como sin responder. */
export const permittedAnswer = (answer: InitialUnits | null, permissions: InitialUnitsPermissions): InitialUnits | null =>
  initialUnitsOptions(permissions).some(({ value }) => value === answer) ? answer : null

export interface InitialStock {
  supplyType: ProductSupplyType | null
  /** Respuesta a «¿Ya tienes unidades?»; solo aplica a lo comprado. */
  answer: InitialUnits | null
  units: number
  /** Costo por unidad como se escribió, '' = vacío. */
  cost: string
}

export interface InitialEntry {
  origin: InventoryEntryOrigin
  units: number
  unitCost: string | null
}

/** Qué falta para poder crear el producto, o null. */
export const initialStockProblem = ({ supplyType, answer, units, cost }: InitialStock): string | null => {
  if (supplyType !== 'PURCHASED') {return null}
  if (answer === null) {return 'Indica si ya tienes unidades.'}
  if (answer !== 'HAD') {return null}
  if (units < 1) {return 'Indica cuántas unidades tienes.'}
  return parseEntryCost(cost) === null ? 'Indica cuánto te costó cada unidad.' : null
}

/** Entrada que se registra al crear el producto (nace en 0), o null si no hay unidades que sumar. */
export const initialEntryOf = ({ supplyType, answer, units, cost }: InitialStock): InitialEntry | null => {
  if (units < 1) {return null}
  if (supplyType === 'PREPARED') {return { origin: 'PRODUCTION', units, unitCost: parseEntryCost(cost) }}
  if (supplyType === 'PURCHASED' && answer === 'HAD') {return { origin: 'OPENING', units, unitCost: parseEntryCost(cost) }}
  return null
}

/** `unknown`: el servidor no respondió y la entrada pudo aplicarse. */
type EntryResult = InventoryEntryResult & { unknown?: boolean }

/** Registra la entrada; sin respuesta la reintenta una vez con los mismos datos (misma clave: no se duplica). */
export const registerInitialEntry = async (
  register: (input: InventoryEntryInput) => Promise<EntryResult>,
  input: InventoryEntryInput
): Promise<EntryResult> => {
  const first = await register(input)
  return !first.success && first.unknown ? register(input) : first
}

/** Aviso cuando las unidades iniciales no quedaron confirmadas. */
export const initialEntryNotice = (result: EntryResult, units: number): { title: string, description: string } => result.unknown
  ? {
    title: 'No se pudieron confirmar las unidades',
    description: `El producto se creó, pero no hubo respuesta al registrar ${units === 1 ? 'su unidad' : `sus ${units} unidades`}: pueden haber quedado. Revisa las existencias antes de agregarlas.`
  }
  : { title: 'Producto creado sin unidades', description: `${result.message} Quedó en 0: agrégalas al editar el producto.` }

/** Pasos del asistente: lo comprado ya viene hecho, no pide adicionales ni complementos (se pueden agregar al editar). */
export const visibleSteps = (supplyType: ProductSupplyType | null, stepCount: number): number[] => {
  const all = Array.from({ length: stepCount }, (_, step) => step)
  return supplyType === 'PURCHASED' ? [0, stepCount - 1] : all
}

/** Paso visible contiguo; se queda en el mismo si no hay más. */
export const neighborStep = (steps: readonly number[], active: number, direction: 1 | -1): number => {
  const candidates = direction === 1 ? steps.filter(step => step > active) : steps.filter(step => step < active).reverse()
  return candidates[0] ?? active
}
