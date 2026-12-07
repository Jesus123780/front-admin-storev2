// TAX-3.4: presentación del impuesto persistido de una venta (recibo, checkout, detalle).
// Sin estado ni npm-pkg-hook (mockeado en jest). Nunca lee el catálogo actual.
import { isVerified } from '../view/components/ViewOrder/helpers/order-financials'
import type { SaleFinancials } from '../view/components/ViewOrder/types/order'

export interface TaxBreakdownRow {
  code: string
  kind: string
  rate: number
  base: number
  tax: number
}

export interface SaleTaxView {
  /** Impuesto incluido en los precios (informativo). */
  included: number
  /** Impuesto excluido, sumado encima de la mercancía. */
  added: number
  summary: TaxBreakdownRow[]
}

const NAMES: Record<string, string> = {
  IVA_EXENTO: 'IVA exento',
  IVA_EXCLUIDO: 'Excluido de IVA',
  NO_GRAVADO: 'No gravado',
  INC_BOLSA: 'Imp. bolsa'
}

const num = (value: unknown): number => {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** Unidades menores (centavos enteros) para comparar importes sin error de coma flotante. */
const toMinor = (value: number): number => Math.round(value * 100)

/**
 * Etiqueta de la tarifa: "IVA 19%", "INC 8%", "Imp. bolsa".
 * @param code código fiscal efectivo (snapshot).
 * @param kind PERCENT | PER_UNIT.
 * @param rate porcentaje del snapshot.
 * @returns etiqueta corta.
 */
export const taxRateLabel = (code: string, kind?: string, rate?: unknown): string => {
  if (NAMES[code]) {return NAMES[code]}
  if (kind === 'PER_UNIT') {return code}
  const family = code.split('_')[0] || code
  return `${family} ${num(rate)}%`
}

/**
 * Normaliza el desglose (`taxSummary` de getOneSalesStore o del motor).
 * @param rows filas con `taxCode|code`, `taxKind|kind`, `rate`, `base`, `tax`.
 * @returns filas tipadas.
 */
export const toTaxBreakdown = (rows: unknown): TaxBreakdownRow[] => (Array.isArray(rows) ? rows : [])
  .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
  .map(row => ({
    code: String(row.taxCode ?? row.code ?? ''),
    kind: String(row.taxKind ?? row.kind ?? 'PERCENT'),
    rate: num(row.rate),
    base: num(row.base),
    tax: num(row.tax)
  }))
  .filter(row => row.code !== '')

/**
 * "IVA 19% · Base $X · Imp. $Y".
 * @param row fila del desglose.
 * @param money formateador de moneda.
 * @returns texto.
 */
export const taxBreakdownText = (row: TaxBreakdownRow, money: (value: number) => string): string =>
  `${taxRateLabel(row.code, row.kind, row.rate)} · Base ${money(row.base)} · Imp. ${money(row.tax)}`

/**
 * Aviso del total: todo incluido → informativo; con excluidos → suma.
 * @param view impuestos de la venta.
 * @param money formateador de moneda.
 * @returns texto o null si no hay impuestos.
 */
export const taxNotice = (view: SaleTaxView | null | undefined, money: (value: number) => string): string | null => {
  if (!view || !view.summary.length) {return null}
  return view.added > 0 ? `+ Impuestos ${money(view.added)}` : 'Precios con impuestos incluidos'
}

/**
 * Impuestos persistidos de la venta (`financials.tax` + `taxSummary`). null en ventas sin snapshot fiscal.
 * @param sale venta de getOneSalesStore.
 * @returns vista fiscal o null.
 */
export const saleTaxView = (sale: unknown): SaleTaxView | null => {
  const record = sale && typeof sale === 'object' ? sale as Record<string, unknown> : {}
  const financials = record.financials && typeof record.financials === 'object' ? record.financials as Record<string, unknown> : {}
  const totals = financials.tax && typeof financials.tax === 'object' ? financials.tax as Record<string, unknown> : null
  if (!totals && (record.taxEngineVersion === null || record.taxEngineVersion === undefined)) {return null}
  return {
    included: num(totals?.includedTotal ?? record.taxIncludedTotal),
    added: num(totals?.addedTotal ?? record.taxAddedTotal),
    summary: toTaxBreakdown(record.taxSummary)
  }
}

/**
 * Línea compacta del impuesto para el resumen del cobro POS (`cartTaxTotals` de useSales).
 * @param totals totales fiscales del carrito o null.
 * @returns tarifa (única) o "impuestos", monto y si va incluido; null sin impuestos. Con impuesto sumado e
 * incluido a la vez, la línea lleva lo sumado (es lo que cambia el total) y `alsoIncluded` el incluido.
 */
export const checkoutTaxLine = (
  totals: { taxIncluded?: unknown; taxAdded?: unknown; taxSummary?: unknown; taxBorneByMerchant?: unknown } | null | undefined
): { label: string; amount: number; included: boolean; alsoIncluded?: number; borne?: number; breakdown?: Array<{ label: string; amount: number }> } | null => {
  if (!totals) {return null}
  const added = num(totals.taxAdded)
  const included = num(totals.taxIncluded)
  // D-14: impuesto fijo de la cortesía (bolsa regalada), causado y a cargo del comercio; no lo paga el cliente.
  const borne = num(totals.taxBorneByMerchant)
  const amount = added > 0 ? added : included
  if (!(amount > 0) && !(borne > 0)) {return null}
  const rows = toTaxBreakdown(totals.taxSummary).filter(row => row.tax > 0)
  // Sumado e incluido a la vez: `amount` es solo lo sumado; el incluido viaja aparte y ninguna tarifa nombra la línea.
  const alsoIncluded = added > 0 && included > 0 ? included : 0
  const label = rows.length === 1 && !(alsoIncluded > 0) ? taxRateLabel(rows[0].code, rows[0].kind, rows[0].rate) : 'impuestos'
  // Con más de una tarifa, el resumen del cobro muestra cada una bajo la línea de impuestos, pero solo si
  // las filas suman exactamente el monto de la línea (en centavos). `taxSummary` agrupa por tarifa todo el
  // impuesto causado: mezcla incluido con sumado y trae el que asume el comercio (cortesía), que no son
  // parte de `amount`; en esos casos el desglose no cuadra y no se envía.
  const reconciles = amount > 0 && rows.reduce((sum, row) => sum + toMinor(row.tax), 0) === toMinor(amount)
  const breakdown = rows.length > 1 && reconciles ? rows.map(row => ({ label: taxRateLabel(row.code, row.kind, row.rate), amount: row.tax })) : null
  return { label, amount, included: added <= 0, ...(alsoIncluded > 0 ? { alsoIncluded } : {}), ...(borne > 0 ? { borne } : {}), ...(breakdown ? { breakdown } : {}) }
}

/**
 * Notas fiscales del comercio para el resumen del cobro. Informativas: explican por qué un producto se
 * cobra sin el impuesto de su categoría. Sin impuestos activos no hay notas.
 * @param status `taxStatus` de useSales.
 * @returns notas en español; vacío si no aplica ninguna.
 */
export const checkoutFiscalNotes = (
  status: { taxEnabled?: boolean; vatResponsible?: boolean; exemptProducer?: boolean | null } | null | undefined
): string[] => {
  if (!status?.taxEnabled) {return []}
  const notes: string[] = []
  if (status.vatResponsible === false) {notes.push('Este comercio no es responsable de IVA: no se cobra IVA ni impuesto a la bolsa.')}
  if (status.exemptProducer === false) {notes.push('Los productos exentos se venden como excluidos de IVA.')}
  return notes
}

/**
 * Fila del detalle fiscal de una venta. Aquí no se calcula nada: `included`, `added` y `delivery` son importes
 * persistidos al vender; `borne` viene de la reconstrucción del servidor (`financials.calculated`), no del snapshot.
 */
export interface SaleFiscalRow {
  key: 'included' | 'added' | 'delivery' | 'borne'
  label: string
  amount: number
}

export interface SaleFiscalDetail {
  rows: SaleFiscalRow[]
  /** Texto cuando la venta no tiene desglose fiscal o no causó impuesto. */
  note: string | null
}

export const SALE_WITHOUT_TAX_SNAPSHOT_NOTE = 'Venta registrada sin desglose de impuestos.'
export const SALE_WITHOUT_TAX_NOTE = 'Esta venta no causó impuestos.'

/**
 * Detalle fiscal de la venta para la vista de la orden: impuesto incluido en los precios, impuesto
 * sumado, la parte que corresponde al domicilio propio y el impuesto que asumió el comercio en una
 * cortesía. Los tres primeros salen del snapshot guardado al vender; el de la cortesía es una reconstrucción
 * del servidor y solo se muestra cuando la venta está conciliada (mismo criterio que `getSummary`: `isVerified`).
 * El impuesto del domicilio no está en el incluido ni en el sumado: es adicional al de los productos.
 * Con `financials.tax` el resumen de pago
 * (`getSummary`) ya muestra el incluido y el sumado: aquí no se repiten.
 * @param sale venta de getOneSalesStore.
 * @returns filas con importe mayor que cero y, si aplica, una nota.
 */
export const saleFiscalDetail = (sale: unknown): SaleFiscalDetail => {
  const view = saleTaxView(sale)
  if (!view) {return { rows: [], note: sale ? SALE_WITHOUT_TAX_SNAPSHOT_NOTE : null }}
  const record = sale && typeof sale === 'object' ? sale as Record<string, unknown> : {}
  const financials = record.financials && typeof record.financials === 'object' ? record.financials as Record<string, unknown> : {}
  const calculated = financials.calculated && typeof financials.calculated === 'object' ? financials.calculated as Record<string, unknown> : {}
  const candidates: SaleFiscalRow[] = [
    { key: 'included', label: 'Impuestos incluidos en los precios', amount: view.included },
    { key: 'added', label: 'Impuestos sumados al precio', amount: view.added },
    { key: 'delivery', label: 'Impuesto del domicilio (adicional al de los productos)', amount: num(record.taxDeliveryTotal) },
    { key: 'borne', label: 'Impuesto a cargo del comercio (cortesía)', amount: num(calculated.taxBorneByMerchant) }
  ]
  const caused = candidates.filter(row => row.amount > 0)
  // Mismo criterio que `getSummary`: con `financials.tax` esas dos filas ya están en el resumen de pago.
  const inSummary = Boolean(financials.tax && typeof financials.tax === 'object')
  // La fila de la cortesía es una reconstrucción: en una venta en revisión no se presenta como dato confirmado.
  const trusted = isVerified(financials as unknown as SaleFinancials)
  const rows = caused.filter(row => !(inSummary && (row.key === 'included' || row.key === 'added')) && !(row.key === 'borne' && !trusted))
  return { rows, note: caused.length === 0 ? SALE_WITHOUT_TAX_NOTE : null }
}
