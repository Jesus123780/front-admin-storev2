import type { ProductCostSource, ProductProfitability, ProductProfitRecommendationCode } from 'npm-pkg-hook'

type Reason = ProductProfitability['reasons'][number]
type Recommendation = ProductProfitability['recommendations'][number]

/** Formateadores inyectados (moneda y porcentaje del comercio) para que el texto sea puro y comprobable. */
export interface CopyFormat {
  money: (value: number) => string
  percent: (value: number) => string
}

const units = (value: number | null): string => (value === 1 ? '1 unidad' : `${value ?? 0} unidades`)

export const COST_SOURCE_LABEL: Readonly<Record<ProductCostSource, string>> = {
  AVERAGE: 'Costo promedio del inventario',
  SALES_HISTORY: 'Costo promedio de lo vendido en el periodo',
  SUPPLIER_LAST: 'Último costo del proveedor',
  NONE: 'Sin costo registrado'
}

/** Explicación de cada motivo que entrega el motor (el «por qué»). */
export function reasonText (reason: Reason, format: CopyFormat, context: { targetMarginPct: number | null, supplierName: string | null }): string {
  const pct = reason.percent === null ? '' : format.percent(reason.percent)
  const amount = reason.amount === null ? '' : format.money(reason.amount)
  const target = context.targetMarginPct === null ? '' : format.percent(context.targetMarginPct)
  switch (reason.code) {
    case 'SELLING_BELOW_COST': return `El precio sin impuestos no cubre el costo: pierdes ${amount} en cada unidad vendida.`
    case 'ZERO_MARGIN': return 'El precio sin impuestos es igual al costo: cada venta no deja ganancia.'
    case 'MARGIN_BELOW_TARGET': return `El margen actual es ${pct}, por debajo del margen objetivo de ${target}.`
    case 'HISTORY_LOSS': return `En el periodo vendiste ${units(reason.units)} con una pérdida de ${amount} (descuentos, devoluciones o costo mayor al precio).`
    case 'HISTORY_ZERO_MARGIN': return `En el periodo vendiste ${units(reason.units)} sin ganancia: el margen realizado fue 0 %.`
    case 'HISTORY_BELOW_TARGET': return `En el periodo el margen realizado fue ${pct}${target ? `, por debajo del objetivo de ${target}` : ''}.`
    case 'REALIZED_MARGIN_LOWER': return `Lo vendido en el periodo dejó un margen de ${pct}, menor que el del precio actual: descuentos o devoluciones están reduciendo la ganancia.`
    case 'SUPPLIER_COST_UP': return `${context.supplierName ? `${context.supplierName} subió` : 'El proveedor subió'} el costo en ${amount} por unidad: al reponer, el margen sería ${pct}.`
    case 'COST_PROVISIONAL': return 'El costo es provisional: viene de una recepción que aún no tiene factura.'
    case 'COST_UNKNOWN': return 'No hay costo registrado para este producto: no se puede saber si es rentable.'
    case 'PRICE_MISSING': return 'El producto no tiene precio de venta.'
    case 'TAX_UNDETERMINED': return 'No se pudo determinar el impuesto del producto: la base sin impuestos no se calcula.'
    case 'HISTORY_TAXED_UNAVAILABLE': return 'El periodo tiene impuestos recaudados: el resultado realizado por producto no se estima.'
    case 'HISTORY_COST_INCOMPLETE': return `${units(reason.units)} vendidas en el periodo (antes de devoluciones) no tienen costo: el resultado realizado no se calcula.`
    case 'NO_SALES_IN_PERIOD': return 'Sin ventas en el periodo: el diagnóstico usa el precio y el costo actuales.'
    case 'EXTRAS_COST_UNATTRIBUTED': return 'Hay costo de adicionales que no se asigna a ningún producto: la utilidad puede estar sobrestimada.'
    case 'COST_ESTIMATED': return 'El costo es una estimación (no hay existencias valoradas).'
    case 'STOCK_NOT_TRACKED': return 'El producto no controla existencias: sus ventas no registran costo, así que se usa el último costo del proveedor o queda sin costo.'
    default: return ''
  }
}

/** Acción sugerida por el motor, con el precio o costo calculado con el mismo motor de impuestos del cobro. */
export function recommendationText (recommendation: Recommendation, format: CopyFormat, context: { targetMarginPct: number | null, priceIncludesTax: boolean | null }): string {
  const price = recommendation.price === null ? null : format.money(recommendation.price)
  const cost = recommendation.cost === null ? null : format.money(recommendation.cost)
  const target = context.targetMarginPct === null ? null : format.percent(context.targetMarginPct)
  const taxNote = context.priceIncludesTax ? ' (impuesto incluido)' : ''
  const texts: Record<ProductProfitRecommendationCode, string> = {
    RAISE_PRICE: price
      ? (target ? `Sube el precio a ${price}${taxNote} para lograr el margen objetivo de ${target}.` : `Sube el precio al menos a ${price}${taxNote} para dejar de perder.`)
      : 'Sube el precio de venta por encima del costo.',
    NEGOTIATE_COST: cost
      ? (target ? `O negocia un costo de compra de máximo ${cost} por unidad para lograr ${target}.` : `O consigue un costo de compra menor a ${cost} por unidad.`)
      : 'Negocia un menor costo de compra con el proveedor.',
    REVIEW_DISCOUNTS: 'Revisa los descuentos y las devoluciones de este producto.',
    REVIEW_SUPPLIER: price
      ? `Antes de reponer, ajusta el precio a ${price}${taxNote} o busca otro proveedor.`
      : 'Antes de reponer, revisa el precio o busca otro proveedor.',
    REGISTER_COST: 'Registra el costo: inventario inicial valorado, una compra o la receta del producto.',
    INVOICE_RECEIPT: 'Registra la factura del proveedor para confirmar el costo.',
    SET_PRICE: 'Asigna un precio de venta al producto.',
    REVIEW_TAX: 'Revisa el impuesto del producto o de su categoría.',
    SET_TARGET_MARGIN: 'Define un margen objetivo para recibir alertas cuando el margen sea bajo.'
  }

  return texts[recommendation.code] ?? ''
}

/** Motivo principal para el encabezado: el primero de mayor severidad (el servidor ya los ordena). */
export const headlineReason = (profitability: ProductProfitability): Reason | null =>
  profitability.reasons.find(reason => reason.severity !== 'INFO') ?? null

/** Cifra destacada de la alerta del encabezado: viene del motor, ya formateada. */
export interface AlertMetric {
  label: string
  value: string
  /** `danger`: la cifra es el riesgo (pérdida, margen insuficiente). `neutral`: referencia o meta. */
  tone: 'danger' | 'neutral'
  note?: string
}

/** Título de la alerta según el veredicto; `current` = el precio y el costo actuales ya lo hacen no rentable. */
export function alertTitle (verdict: ProductProfitability['verdict'], current: boolean): string {
  if (!current) {return 'Al reponer, este producto dejaría de ser rentable'}
  if (verdict === 'LOSS') {return 'Este producto genera pérdidas'}
  if (verdict === 'BREAK_EVEN') {return 'Este producto no deja ganancia'}

  return 'El margen de este producto está por debajo del objetivo'
}

/**
 * Cifras del motivo principal y de la primera recomendación, para mostrarlas como indicadores en vez de dentro de
 * un párrafo. No calcula nada: solo etiqueta los importes y porcentajes que entrega el motor.
 */
export function alertMetrics (
  reason: Reason | null,
  recommendation: Recommendation | null,
  format: CopyFormat,
  context: { targetMarginPct: number | null, priceIncludesTax: boolean | null }
): AlertMetric[] {
  const metrics: AlertMetric[] = []
  const target = context.targetMarginPct === null ? null : format.percent(context.targetMarginPct)
  const amount = reason?.amount === null || reason?.amount === undefined ? null : format.money(reason.amount)
  const pct = reason?.percent === null || reason?.percent === undefined ? null : format.percent(reason.percent)
  switch (reason?.code) {
    case 'SELLING_BELOW_COST':
      if (amount) {metrics.push({ label: 'Pérdida por unidad', value: amount, tone: 'danger' })}
      break
    case 'HISTORY_LOSS':
      if (amount) {metrics.push({ label: 'Pérdida del periodo', value: amount, tone: 'danger', note: `En ${units(reason.units)}` })}
      break
    case 'ZERO_MARGIN':
      metrics.push({ label: 'Margen actual', value: format.percent(0), tone: 'danger' })
      break
    case 'MARGIN_BELOW_TARGET':
      if (pct) {metrics.push({ label: 'Margen actual', value: pct, tone: 'danger' })}
      if (target) {metrics.push({ label: 'Margen objetivo', value: target, tone: 'neutral' })}
      break
    case 'HISTORY_ZERO_MARGIN':
    case 'HISTORY_BELOW_TARGET':
    case 'REALIZED_MARGIN_LOWER':
      if (pct) {metrics.push({ label: 'Margen del periodo', value: pct, tone: 'danger' })}
      if (target && reason.code === 'HISTORY_BELOW_TARGET') {metrics.push({ label: 'Margen objetivo', value: target, tone: 'neutral' })}
      break
    case 'SUPPLIER_COST_UP':
      if (amount) {metrics.push({ label: 'Aumento del costo por unidad', value: amount, tone: 'danger' })}
      if (pct) {metrics.push({ label: 'Margen al reponer', value: pct, tone: 'neutral' })}
      break
    default:
      break
  }
  const taxNote = context.priceIncludesTax ? 'Impuesto incluido' : undefined
  if (recommendation?.price !== null && recommendation?.price !== undefined) {
    const minimum = recommendation.code === 'RAISE_PRICE' && target === null
    metrics.push({ label: minimum ? 'Precio mínimo recomendado' : 'Precio recomendado', value: format.money(recommendation.price), tone: 'neutral', note: taxNote })
  } else if (recommendation?.cost !== null && recommendation?.cost !== undefined) {
    metrics.push({ label: 'Costo máximo de compra', value: format.money(recommendation.cost), tone: 'neutral' })
  }

  return metrics
}
