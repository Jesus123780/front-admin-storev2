// TAX-3.4: presentación del impuesto persistido de una venta (recibo, checkout, detalle).
// Puro: sin React ni npm-pkg-hook (mockeado en jest). Nunca lee el catálogo actual.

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
 * @returns tarifa (única) o "impuestos", monto y si va incluido; null sin impuestos.
 */
export const checkoutTaxLine = (
  totals: { taxIncluded?: unknown; taxAdded?: unknown; taxSummary?: unknown; taxBorneByMerchant?: unknown } | null | undefined
): { label: string; amount: number; included: boolean; borne?: number } | null => {
  if (!totals) {return null}
  const added = num(totals.taxAdded)
  const included = num(totals.taxIncluded)
  // D-14: impuesto fijo de la cortesía (bolsa regalada), causado y a cargo del comercio; no lo paga el cliente.
  const borne = num(totals.taxBorneByMerchant)
  const amount = added > 0 ? added : included
  if (!(amount > 0) && !(borne > 0)) {return null}
  const rows = toTaxBreakdown(totals.taxSummary).filter(row => row.tax > 0)
  const label = rows.length === 1 ? taxRateLabel(rows[0].code, rows[0].kind, rows[0].rate) : 'impuestos'
  return { label, amount, included: added <= 0, ...(borne > 0 ? { borne } : {}) }
}
