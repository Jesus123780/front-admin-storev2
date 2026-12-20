export type PurchaseGranularity = 'day' | 'week' | 'month'

export interface PurchaseTrendDay { date: string, purchases: string, credits: string, net: string }

export interface PurchaseTrendBuckets {
  /** Clave del intervalo: AAAA-MM-DD (día o lunes de la semana) o AAAA-MM (mes). */
  keys: string[]
  purchases: number[]
  credits: number[]
  net: number[]
  /** Hubo al menos una factura o nota crédito en el periodo (aunque el neto sea cero). */
  hasMovements: boolean
}

const MAX_DAILY_POINTS = 45
const MAX_WEEKLY_POINTS = 180

/** Granularidad legible para el rango: diario hasta 45 días, semanal hasta 180, mensual después. */
export const autoGranularity = (days: number): PurchaseGranularity => (days <= MAX_DAILY_POINTS ? 'day' : days <= MAX_WEEKLY_POINTS ? 'week' : 'month')

const minorOf = (value: string): bigint => {
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) {return BigInt(0)}
  const minor = BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? '').padEnd(2, '0'))
  return match[1] ? -minor : minor
}

const pesos = (minor: bigint): number => Number(minor) / 100

const bucketKey = (date: string, granularity: PurchaseGranularity): string => {
  if (granularity === 'day') {return date}
  if (granularity === 'month') {return date.slice(0, 7)}
  // Semana ISO: lunes como inicio, en calendario UTC (la fecha ya es del negocio).
  const day = new Date(`${date}T00:00:00Z`)
  const offset = (day.getUTCDay() + 6) % 7
  day.setUTCDate(day.getUTCDate() - offset)
  return day.toISOString().slice(0, 10)
}

/**
 * Agrupa la serie diaria exacta del backend. Las sumas se hacen en centavos (bigint) y solo al final se
 * convierten a número para dibujar; los totales mostrados siguen viniendo del servidor.
 * @param items
 * @param granularity
 * @returns Series alineadas por intervalo.
 */
export const bucketPurchaseTrend = (items: readonly PurchaseTrendDay[], granularity: PurchaseGranularity): PurchaseTrendBuckets => {
  const order: string[] = []
  const sums = new Map<string, { purchases: bigint, credits: bigint, net: bigint }>()
  let hasMovements = false
  for (const item of items) {
    const key = bucketKey(item.date, granularity)
    let bucket = sums.get(key)
    if (!bucket) {
      bucket = { purchases: BigInt(0), credits: BigInt(0), net: BigInt(0) }
      sums.set(key, bucket)
      order.push(key)
    }
    const purchases = minorOf(item.purchases)
    const credits = minorOf(item.credits)
    if (purchases !== BigInt(0) || credits !== BigInt(0)) {hasMovements = true}
    bucket.purchases += purchases
    bucket.credits += credits
    bucket.net += minorOf(item.net)
  }
  return {
    keys: order,
    purchases: order.map(key => pesos(sums.get(key)!.purchases)),
    credits: order.map(key => pesos(sums.get(key)!.credits)),
    net: order.map(key => pesos(sums.get(key)!.net)),
    hasMovements
  }
}

export interface DayRange { from: string, to: string }

const DAY_MS = 86_400_000
const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/**
 * Días que cubre un intervalo de la gráfica, recortados al periodo consultado
 * (la primera semana o el último mes pueden empezar o terminar fuera de él).
 * @param key Clave del intervalo (día, lunes de la semana o AAAA-MM).
 * @param granularity
 * @param period Periodo consultado.
 * @returns Rango inclusivo de fechas contables.
 */
export const bucketRange = (key: string, granularity: PurchaseGranularity, period: DayRange): DayRange => {
  let from = key
  let to = key
  if (granularity === 'week') {to = addDays(key, 6)}
  if (granularity === 'month') {
    from = `${key}-01`
    const [year, month] = key.split('-').map(Number)
    to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  }
  return { from: from < period.from ? period.from : from, to: to > period.to ? period.to : to }
}

/**
 * Hay movimientos en una serie diaria del servidor (una factura o nota crédito, aunque el neto sea cero).
 * @param items
 * @returns Verdadero si algún día tiene compras o notas crédito.
 */
export const hasTrendMovements = (items: readonly PurchaseTrendDay[]): boolean =>
  items.some(item => minorOf(item.purchases) !== BigInt(0) || minorOf(item.credits) !== BigInt(0))
