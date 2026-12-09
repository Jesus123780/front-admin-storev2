export interface StockMonthData {
  month: number
  entries: number
  sales: number
  refunds: number
  adjustments: number
  net: number
}

export interface StockChartSeries { id: 'entries' | 'sales' | 'refunds' | 'adjustments', label: string, values: Array<number | null> }

export interface StockChartModel {
  series: StockChartSeries[]
  totals: Record<StockChartSeries['id'], number>
  hasData: boolean
}

/**
 * Series del kardex por mes. Los meses que aún no llegan (año en curso) son `null`, nunca cero. Entradas, ventas y
 * devoluciones son unidades en valor absoluto; los ajustes conservan su signo (un ajuste puede restar).
 */
export function buildStockChart (months: readonly StockMonthData[], statuses: ReadonlyArray<'closed' | 'open' | 'future'>): StockChartModel {
  const ordered = [...months].sort((a, b) => a.month - b.month)
  const pick = (id: StockChartSeries['id']): Array<number | null> => ordered.map((item, index) => (statuses[index] === 'future' ? null : item[id]))
  const series: StockChartSeries[] = [
    { id: 'entries', label: 'Entradas', values: pick('entries') },
    { id: 'sales', label: 'Ventas', values: pick('sales') },
    { id: 'refunds', label: 'Devoluciones', values: pick('refunds') },
    { id: 'adjustments', label: 'Ajustes', values: pick('adjustments') }
  ]
  const total = (id: StockChartSeries['id']): number => ordered.reduce((sum, item) => sum + item[id], 0)

  return {
    series,
    totals: { entries: total('entries'), sales: total('sales'), refunds: total('refunds'), adjustments: total('adjustments') },
    hasData: ordered.some(item => item.entries !== 0 || item.sales !== 0 || item.refunds !== 0 || item.adjustments !== 0)
  }
}
