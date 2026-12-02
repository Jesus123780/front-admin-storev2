import {
 minor, moneyNumber, percentMinor 
} from 'exact-cart-totals'

/** Ley 1935/2018: la propina sugerida no puede superar el 10 % del consumo. */
export const MAX_SUGGESTED_TIP_PERCENT = 10

/**
 * Porcentaje sugerido efectivo: el de la configuración, acotado a 0–10 %.
 * @param configured `suggestedTipPercent` de la configuración de la tienda.
 * @returns porcentaje entero entre 0 y 10.
 */
export const suggestedTipPercent = (configured: unknown): number => {
  const value = Number(configured)
  return Number.isFinite(value) && value > 0 ? Math.min(Math.trunc(value), MAX_SUGGESTED_TIP_PERCENT) : 0
}

/**
 * Propina sugerida exacta sobre el consumo (neto de mercancía; sin domicilio ni propina).
 * @param consumption neto de mercancía del checkout.
 * @param percent porcentaje sugerido (0–10).
 * @returns monto con 2 decimales (half-up); 0 si no aplica.
 */
export const suggestedTipAmount = (consumption: unknown, percent: number): number => {
  if (!(percent > 0)) {return 0}
  try { return moneyNumber(percentMinor(minor(consumption ?? 0, 'consumption'), percent, 'half-up', 'tip')) } catch { return 0 }
}
