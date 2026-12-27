import { buildProductTaxInput } from 'npm-pkg-hook'

import { normalizeName, toAmount } from '../create/validation'
import { toMeasureUnit } from '../measure-unit/measureUnit'
import { toSupplyType } from '../supply-type/supplyType'
import { buildStockLimits } from './stockLimits'

/** Valores del formulario o del producto leído: comparten nombres de campo. */
export type ProductValues = Record<string, unknown>

/** Campos que se guardan sin transformar. */
const PLAIN_FIELDS = ['ProUniDisponibles', 'ProDescription', 'ProProtegido', 'ProAssurance', 'ProWidth', 'ProHeight', 'ProLength', 'ProWeight', 'ProQuantity', 'ProOutstanding', 'ProDelivery', 'ProVoltaje', 'pState', 'sTateLogistic'] as const

const buildInput = (values: ProductValues, withLimits: boolean): ProductValues => ({
  pName: normalizeName(values.pName as string),
  ProPrice: toAmount(values.ProPrice) ?? 0,
  ProDescuento: toAmount(values.ProDescuento) ?? 0,
  ValueDelivery: toAmount(values.ValueDelivery) ?? 0,
  ...Object.fromEntries(PLAIN_FIELDS.map(field => [field, values[field]])),
  // Un código vacío no borra el guardado.
  ...(values.ProBarCode ? { ProBarCode: values.ProBarCode } : {}),
  // Sin tipo elegido no se envía: no borra ni adivina.
  ...(toSupplyType(values.supplyType as string) ? { supplyType: values.supplyType } : {}),
  // Opcional: null la quita.
  measureUnit: toMeasureUnit(values.measureUnit),
  ...(withLimits ? buildStockLimits(values) : {}),
  // Impuesto: null explícito = hereda de la tienda.
  ...buildProductTaxInput(values)
})

const same = (left: unknown, right: unknown): boolean => String(left ?? '') === String(right ?? '')

/**
 * Lo que la persona cambió respecto a lo que leyó, y el valor leído de esos campos. Enviar solo eso evita devolver a
 * su valor viejo lo que otro equipo cambió mientras la ficha estaba abierta.
 */
export const productChanges = (form: ProductValues, read: ProductValues, withLimits: boolean): { changes: ProductValues, expected: ProductValues } => {
  const next = buildInput(form, withLimits)
  const before = buildInput(read, withLimits)
  const fields = Object.keys(next).filter(field => !same(next[field], before[field]))
  return {
    changes: Object.fromEntries(fields.map(field => [field, next[field]])),
    expected: Object.fromEntries(fields.filter(field => field in read).map(field => [field, read[field] ?? null]))
  }
}

/**
 * Llegó una lectura nueva con la ficha abierta: lo que la persona no tocó se actualiza y lo que estaba escribiendo se
 * conserva, junto con el valor que ella había visto (así el servidor avisa si alguien más lo cambió).
 */
export const mergeRead = (form: ProductValues, read: ProductValues, fresh: ProductValues): { form: ProductValues, read: ProductValues } => {
  const edited = Object.keys(productChanges(form, read, true).changes).filter(field => field in productChanges(form, fresh, true).changes)
  const pick = (values: ProductValues) => Object.fromEntries(edited.map(field => [field, values[field]]))
  return { form: { ...fresh, ...pick(form) }, read: { ...fresh, ...pick(read) } }
}
