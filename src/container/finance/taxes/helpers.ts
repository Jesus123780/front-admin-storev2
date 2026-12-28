import { moneyNumber, productMinor } from 'exact-cart-totals'
import type { TaxReport, TaxReportRow } from 'npm-pkg-hook'

/** Id del reporte fiscal en el catálogo de exportación (back: report-catalog). */
export const TAX_REPORT_ID = 'financial.taxes'
/** D-1: el reporte fiscal corta en días civiles de Colombia (back: TAX_REPORT_TIMEZONE). */
export const TAX_REPORT_TIME_ZONE = 'America/Bogota'

/** H11: null = algún monto del agregado no es parseable (se muestra "—", nunca 0). */
export interface TaxReportSummary {
  /** IVA generado neto (ventas − devoluciones) del periodo; no resta el IVA descontable de compras ni de gastos. */
  ivaNetTax: number | null
  /** INC de consumo neto del periodo (sin bolsas). */
  incNetTax: number | null
  /** R3.03: impuesto a las bolsas plásticas (tributo DIAN 22), separado del INC de consumo. */
  bagNetTax: number | null
  /** Base neta de las tarifas gravadas (IVA e INC porcentuales, incluida la tarifa 0 de exentos). */
  taxedBase: number | null
}

const NON_TAXED_CODES = new Set(['IVA_EXCLUIDO', 'NO_GRAVADO'])

const toNumber = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/**
 * MON-3: suma exacta en unidades menores con el motor (sin acumular en float).
 * Cada sumando se lleva a centavos half-up. H11: un valor ausente o no monetario NO cuenta 0: la suma es null.
 * @param values montos del reporte (número o decimal en texto).
 * @returns suma con 2 decimales, o null si algún monto no es parseable.
 */
export const sumMoney = (values: readonly unknown[]): number | null => {
  let total = BigInt(0)
  for (const value of values) {
    if (typeof value !== 'number' && typeof value !== 'string') {
      return null
    }
    // El motor solo parsea magnitudes: el signo (devoluciones netas) se aplica aparte.
    const raw = typeof value === 'number' ? value : value.trim()
    const negative = typeof raw === 'number' ? raw < 0 : raw.startsWith('-')
    const magnitude = typeof raw === 'number' ? Math.abs(raw) : negative ? raw.slice(1) : raw
    try { const units = productMinor(magnitude, 1, 'half-up', 'taxReport'); total = negative ? total - units : total + units } catch { return null }
  }
  return total < BigInt(0) ? -moneyNumber(-total) : moneyNumber(total)
}

export const isTaxedRow = (row: Pick<TaxReportRow, 'family' | 'kind' | 'taxCode'>): boolean =>
  (row.family === 'IVA' || row.family === 'INC') && row.kind === 'PERCENT' && !NON_TAXED_CODES.has(row.taxCode)

/** Agregados de las tarjetas resumen. Los netos ya descuentan devoluciones (back). */
export const summarizeTaxReport = (report: Pick<TaxReport, 'rows' | 'totals'> | null | undefined): TaxReportSummary => {
  const byFamily = report?.totals?.byFamily ?? []
  const familyTax = (family: string) => sumMoney(byFamily.filter(item => item.family === family).map(item => item.netTax))
  const taxedBase = sumMoney((report?.rows ?? []).filter(isTaxedRow).map(row => row.netBase))
  return { ivaNetTax: familyTax('IVA'), incNetTax: familyTax('INC'), bagNetTax: familyTax('BOLSA'), taxedBase }
}

/** Etiqueta de la tarifa: "19 %" o "$ 73 por unidad" (formato inyectado para no depender del locale). */
export const rateLabel = (
  row: Pick<TaxReportRow, 'kind' | 'rate'>,
  formatMoney: (value: number) => string
): string => row.kind === 'PER_UNIT'
  ? `${formatMoney(toNumber(row.rate))} por unidad`
  : `${toNumber(row.rate)} %`

export const FAMILY_LABEL: Record<string, string> = {
  IVA: 'IVA',
  INC: 'INC',
  BOLSA: 'Bolsas (DIAN 22)',
  NONE: 'Sin impuesto',
  UNKNOWN: 'Sin clasificar'
}

export const familyLabel = (family: string): string => FAMILY_LABEL[family] ?? family

const FAMILY_ORDER: Record<string, number> = { IVA: 0, INC: 1, BOLSA: 2, NONE: 3, UNKNOWN: 4 }

/** R3.03: concepto contable del cuadre → cuenta por pagar que lo recibe (2408 / 2495 por defecto). */
export const CONCEPT_LABEL: Record<string, string> = {
  TAX_PAYABLE_VAT: 'IVA por pagar',
  TAX_PAYABLE_INC: 'Impuesto al consumo por pagar (INC + bolsas)'
}

export const conceptLabel = (concept: string): string => CONCEPT_LABEL[concept] ?? concept

/** Filas ordenadas por familia y tarifa descendente (orden de la declaración). */
export const sortTaxRows = <T extends Pick<TaxReportRow, 'family' | 'rate' | 'taxCode'>>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) =>
    (FAMILY_ORDER[a.family] ?? 9) - (FAMILY_ORDER[b.family] ?? 9) ||
    toNumber(b.rate) - toNumber(a.rate) ||
    a.taxCode.localeCompare(b.taxCode))

/** Fecha local → día civil YYYY-MM-DD (el picker trabaja en días locales de la tienda). */
export const toYMD = (date: Date): string => {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Mes en curso hasta hoy, con "hoy" en hora de Colombia (el picker trabaja con días de calendario). */
export const currentMonthRange = (now: Date = new Date()) => {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: TAX_REPORT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now).split('-').map(Number)
  return { startDate: new Date(y, m - 1, 1), endDate: new Date(y, m - 1, d) }
}
