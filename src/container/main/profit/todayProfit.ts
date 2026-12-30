import type { SalesTrend } from 'npm-pkg-hook'

type ProfitPoint = Pick<SalesTrend['points'][number], 'bucket' | 'revenue' | 'orders' | 'refundCount' | 'status' | 'metrics'>
/** Solo los campos de la tendencia que necesita la tarjeta. */
export interface TodayProfitTrend {
  range?: { endAt: string }
  points: ProfitPoint[]
  previousPoints: ProfitPoint[]
  metrics?: Pick<NonNullable<SalesTrend['metrics']>[number], 'id' | 'value'>[]
  coverage?: Pick<NonNullable<SalesTrend['coverage']>, 'soldUnits' | 'unknownCostUnits'> | null
}

/** Métricas del registro del servidor: aquí no se calcula ninguna utilidad. */
export const TODAY_PROFIT_METRICS = ['gross_profit', 'gross_margin', 'revenue_ex_tax', 'net_cogs', 'purchase_cost_adjustments', 'delivery_income', 'courier_cost', 'couriers_without_cost'] as const

/** Qué es y qué no es la ganancia del día. */
export const TODAY_PROFIT_HINT = 'Lo vendido hoy sin impuestos ni devoluciones, menos lo que te costaron esos productos según tus compras. Suma el domicilio que cobras para tu negocio, no el de un tercero. Una devolución de otro día o un cambio de precio del proveedor cuenta hoy. No descuenta gastos, nómina, arriendo ni lo que le pagas al mensajero.'

export interface TodayProfit {
  /** Ganancia (utilidad bruta) del día; null = no se puede calcular, nunca cero. */
  profit: number | null
  margin: number | null
  revenue: number | null
  /** Costo de lo vendido hoy, sin el ajuste de abajo. */
  cost: number | null
  /** Diferencia de lo ya vendido cuando el proveedor facturó otro precio (positivo: costó más); 0 = no hubo. */
  supplierAdjustment: number
  /** Domicilios que cobró el comercio para sí, sin impuesto; ya sumados en `profit`. */
  delivery: number
  /** Lo que indicaste que te cuesta el mensajero. NO está restado de `profit`: su pago va en gastos. */
  courier: number
  /** Domicilios de un mensajero externo sin costo indicado al vender. */
  couriersWithoutCost: number
  /** Variación % frente a ayer hasta `comparedUntil`; null si no es comparable. */
  change: number | null
  /** Hora hasta la que se compara con ayer, p. ej. «10:00 a. m.». */
  comparedUntil: string | null
  /** Ganancia acumulada por hora, desde la hora anterior al primer movimiento hasta ahora. */
  series: number[]
  /** Ventas netas acumuladas por hora, solo cuando `series` no alcanza para una gráfica: falta la ganancia del día o la de alguna hora. */
  salesSeries: number[]
  hasMovement: boolean
  /** Por qué no hay cifra. */
  notice: string | null
}

const known = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const cents = (value: number): number => Math.round(value * 100) / 100

const profitOf = (point: ProfitPoint): number | null =>
  known(point.metrics?.find(metric => metric.id === 'gross_profit')?.value)

/** Acumulado por intervalo; null si alguno no tiene cifra, aunque el total del día sí se conozca (venta sin costo devuelta hoy). */
const accumulate = (points: ProfitPoint[]): number[] | null => {
  const result: number[] = []
  let running = 0
  for (const point of points) {
    const value = profitOf(point)
    if (value === null) { return null }
    running = cents(running + value)
    result.push(running)
  }
  return result
}

/** Desde la hora anterior al primer movimiento; si fue en la primera hora del día se parte de cero para que haya línea. */
const fromFirstMove = (totals: number[], first: number): number[] =>
  first === 0 ? [0, ...totals] : totals.slice(first - 1)

/** Ventas netas acumuladas, desde la hora anterior al primer movimiento. */
const accumulateSales = (points: ProfitPoint[]): number[] => {
  // Una corrección de una venta anterior mueve las ventas sin sumar pedidos ni devoluciones.
  const first = points.findIndex(point => point.orders > 0 || point.refundCount > 0 || (known(point.revenue) ?? 0) !== 0)
  if (first === -1) { return [] }
  let running = 0
  const totals = points.map(point => (running = cents(running + (known(point.revenue) ?? 0))))
  return fromFirstMove(totals, first)
}

/** «2026-12-26T10:00» → «10:00 a. m.». */
const hourLabel = (bucket: string): string => {
  const hour = Number(bucket.slice(11, 13))
  return `${hour % 12 || 12}:00 ${hour < 12 ? 'a' : 'p'}. m.`
}

const noticeOf = (trend: TodayProfitTrend): string => {
  const missing = trend.coverage?.unknownCostUnits ?? 0
  const sold = trend.coverage?.soldUnits ?? 0
  if (missing <= 0) { return 'Hay productos vendidos o devueltos sin costo registrado.' }
  // En un plato con receta el servidor cuenta las unidades de sus insumos.
  return `${missing} de ${sold} ${sold === 1 ? 'unidad vendida' : 'unidades vendidas'} (o insumos) sin costo registrado.`
}

/**
 * Lee la ganancia de hoy de la tendencia por hora del servidor.
 * @param trend - `getDashboardSalesTrend` del día por hora, con TODAY_PROFIT_METRICS.
 * @returns Modelo de la ganancia, o null sin datos.
 */
export const buildTodayProfit = (trend: TodayProfitTrend | null | undefined): TodayProfit | null => {
  if (!trend || !Array.isArray(trend.points)) { return null }
  const total = (id: string): number | null => known(trend.metrics?.find(metric => metric.id === id)?.value)
  const profit = total('gross_profit')

  const firstFuture = trend.points.findIndex(point => point.status === 'future')
  const started = firstFuture === -1 ? trend.points : trend.points.slice(0, firstFuture)
  const accumulated = accumulate(started)
  const firstMove = started.findIndex(point => point.orders > 0 || point.refundCount > 0 || profitOf(point) !== 0)
  const hasMovement = firstMove !== -1
  const series = profit === null || !hasMovement || !accumulated ? [] : fromFirstMove(accumulated, firstMove)

  // El día va por la mitad: se comparan solo las horas ya terminadas, las mismas de ayer. La hora en curso queda fuera:
  // a las 10:05 la de ayer ya trae lo vendido hasta las 10:59.
  const open = started.findIndex(point => point.status === 'open')
  const closed = open === -1 ? started.length : open
  const now = accumulate(started.slice(0, closed))?.at(-1) ?? null
  const before = accumulate((trend.previousPoints ?? []).slice(0, closed))?.at(-1) ?? null
  const netCost = total('net_cogs')
  const supplierAdjustment = total('purchase_cost_adjustments') ?? 0
  const ratio = now === null || before === null || before === 0
    ? null
    : cents(((now - before) / Math.abs(before)) * 100)
  // Contra una base casi nula sale «+4.636 %»: no dice nada.
  const change = ratio !== null && Math.abs(ratio) < 1000 ? ratio : null

  return {
    profit,
    margin: total('gross_margin'),
    revenue: total('revenue_ex_tax'),
    cost: netCost === null ? null : cents(netCost - supplierAdjustment),
    supplierAdjustment,
    delivery: total('delivery_income') ?? 0,
    courier: total('courier_cost') ?? 0,
    couriersWithoutCost: total('couriers_without_cost') ?? 0,
    change,
    comparedUntil: change === null || open === -1 ? null : hourLabel(started[open].bucket),
    series,
    salesSeries: series.length < 2 ? accumulateSales(started) : [],
    hasMovement,
    notice: profit === null ? noticeOf(trend) : null
  }
}

/**
 * Costo del mensajero, cierto antes y después de registrar su pago: no se sabe si ya está en gastos.
 * @param today - Modelo de la ganancia.
 * @param format - Formato de moneda.
 * @returns «No resta el mensajero: $ 5.000, va en gastos», o vacío si no hay.
 */
export const courierNoteOf = (
  { courier, couriersWithoutCost: missing }: Pick<TodayProfit, 'courier' | 'couriersWithoutCost'>,
  format: (value: number) => string
): string => [
  courier ? `No resta el mensajero: ${format(courier)}, va en gastos` : '',
  missing ? `${missing} ${missing === 1 ? 'domicilio externo' : 'domicilios externos'} sin indicar cuánto cuesta el mensajero` : ''
].filter(Boolean).join(' · ')
