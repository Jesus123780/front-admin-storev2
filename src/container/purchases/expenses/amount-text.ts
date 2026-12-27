import { decimalText } from '../payables/allocation'

/**
 * Importe que entrega `AmountInput` → texto para el estado. Un `number` puede traer
 * residuo de coma flotante: hay que redondear aquí; como texto ya no se reconoce.
 * @param value Valor del campo, sin separadores de miles.
 * @returns Texto decimal con punto, o vacío.
 */
export const amountText = (value: string | number | null | undefined): string =>
  (typeof value === 'number' && !Number.isInteger(value) ? decimalText(value) : String(value ?? ''))
