/**
 * Rótulo de todo comprobante que no es un documento electrónico expedido y aceptado (H-03). El backend decide con
 * `StoreOrders.nonFiscalLegend` (null cuando sí hay documento); aquí solo se usa antes de registrar la venta y como
 * respaldo. Mismo texto que NON_FISCAL_RECEIPT_LEGEND del backend.
 */
export const NON_FISCAL_RECEIPT_LEGEND = 'Comprobante interno. No es factura ni documento equivalente.'

/** `null` es una respuesta (hay documento expedido); cualquier otro valor sin texto conserva el rótulo. */
export const nonFiscalLegendOf = (value: unknown): string | null =>
  value === null ? null : typeof value === 'string' && value.trim() !== '' ? value : NON_FISCAL_RECEIPT_LEGEND
