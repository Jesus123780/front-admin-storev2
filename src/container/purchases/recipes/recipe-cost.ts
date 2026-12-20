import { toMinor } from '../invoices/invoice-format'

/**
 * Costo en centavos de una línea de receta, igual que el servidor: valor del inventario × cantidad ÷ existencias,
 * redondeado al centavo (mitad hacia arriba). No usa el costo promedio ya redondeado por unidad: en insumos por gramo
 * ($4.000/kg = $0,004/g) ese promedio es $0,00 y la receta saldría gratis.
 * @param value Valor total del inventario del insumo (decimal con hasta dos centavos) o null si no tiene costo.
 * @param qtyOnHand Existencias actuales del insumo.
 * @param qty Cantidad del insumo en la receta.
 * @returns Costo en centavos, o null si no se puede calcular.
 */
export const lineCostMinor = (value: string | null, qtyOnHand: number, qty: number): bigint | null => {
  const valueMinor = toMinor(value)
  if (valueMinor === null || valueMinor < BigInt(0) || !Number.isSafeInteger(qtyOnHand) || qtyOnHand <= 0 || !Number.isSafeInteger(qty) || qty <= 0) {return null}
  const numerator = valueMinor * BigInt(qty)
  const denominator = BigInt(qtyOnHand)
  return (numerator * BigInt(2) + denominator) / (denominator * BigInt(2))
}
