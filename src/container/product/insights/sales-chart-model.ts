export interface ProductSalesMonthData {
  month: number
  unitsSold: number
  grossRevenue: number
  discountedRevenue: number
  soldRevenue: number
  refundedUnits: number
}

export interface ProductSalesByMonthData {
  year: number
  isPartial: boolean
  months: readonly ProductSalesMonthData[]
}

export interface ProductSalesChartModel {
  labels: string[]
  tooltipLabels: string[]
  /** Ventas por mes (bruto − descuentos, antes de devoluciones); meses futuros `null`, nunca cero. */
  sold: Array<number | null>
  statuses: Array<'closed' | 'open' | 'future'>
  months: ProductSalesMonthData[]
  totals: { sold: number, gross: number, discounted: number, units: number, refundedUnits: number }
  hasSales: boolean
}

const monthName = (month: number, style: 'short' | 'long', locale: string): string =>
  new Intl.DateTimeFormat(locale, { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, month - 1, 1)))

/**
 * Adapta las ventas mensuales del producto a las series del gráfico. Los totales se suman en centavos enteros
 * para no arrastrar error de coma flotante. `currentMonth`/`currentYear` vienen del reloj del negocio.
 */
export function buildProductSalesChart (
  data: ProductSalesByMonthData,
  clock: { year: number, month: number },
  locale = 'es-CO'
): ProductSalesChartModel {
  const cents = (value: number): number => Math.round(value * 100)
  const months = [...data.months].sort((a, b) => a.month - b.month)
  const statusOf = (month: number): 'closed' | 'open' | 'future' => {
    if (data.year < clock.year) { return 'closed' }
    if (data.year > clock.year) { return 'future' }

    return month < clock.month ? 'closed' : month === clock.month ? 'open' : 'future'
  }
  const statuses = months.map(item => statusOf(item.month))
  const sum = (pick: (item: ProductSalesMonthData) => number): number => months.reduce((total, item) => total + cents(pick(item)), 0) / 100
  const units = months.reduce((total, item) => total + item.unitsSold, 0)
  const gross = sum(item => item.grossRevenue)

  return {
    labels: months.map(item => `${monthName(item.month, 'short', locale).replace('.', '')}.`),
    tooltipLabels: months.map(item => `${monthName(item.month, 'long', locale)} ${data.year}`),
    sold: months.map((item, index) => (statuses[index] === 'future' ? null : item.soldRevenue)),
    statuses,
    months,
    totals: {
      sold: sum(item => item.soldRevenue),
      gross,
      discounted: sum(item => item.discountedRevenue),
      units,
      refundedUnits: months.reduce((total, item) => total + item.refundedUnits, 0)
    },
    hasSales: units > 0 || gross > 0 || months.some(item => item.refundedUnits > 0)
  }
}
