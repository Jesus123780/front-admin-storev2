import {
 addDays, daysBetween, shortDate, toMinor 
} from './invoice-format'

export interface DateRange { from: string, to: string }

/** Periodo inmediatamente anterior de la misma duración (1–19 dic → 12–30 nov). */
export const previousRange = ({ from, to }: DateRange): DateRange => {
  const length = Math.max(daysBetween(from, to), 0) + 1
  const prevTo = addDays(from, -1)
  return { from: addDays(prevTo, -(length - 1)), to: prevTo }
}

export interface PeriodComparison { direction: 'up' | 'down' | 'flat', label: string }

/**
 * Variación de compras netas frente al periodo anterior, con los totales exactos del servidor.
 * Sin base fiable (anterior en cero o negativo, actual negativo, formato inválido) no hay comparación:
 * un porcentaje sobre cero o con signos mezclados no significa nada.
 * @param current
 * @param previous
 * @param range
 * @returns Comparación o null.
 */
export const comparePeriods = (current: string, previous: string, range: DateRange): PeriodComparison | null => {
  const now = toMinor(current)
  const before = toMinor(previous)
  if (now === null || before === null || before <= BigInt(0) || now < BigInt(0)) {return null}
  const percent = Math.round(Number((now - before) * BigInt(1000) / before) / 10)
  const span = `${shortDate(range.from)} – ${shortDate(range.to)}`
  if (percent === 0) {return { direction: 'flat', label: `Igual que ${span}` }}
  return { direction: percent > 0 ? 'up' : 'down', label: `${percent > 0 ? '+' : '−'}${Math.abs(percent).toLocaleString('es-CO')} % vs. ${span}` }
}

/** Importe positivo del servidor mayor que cero (exacto, sin flotantes). */
export const isPositive = (value: string | null | undefined): boolean => (toMinor(value) ?? BigInt(0)) > BigInt(0)

export interface BalanceComposition { overdue: number, dueSoon: number, rest: number }

/**
 * Proporciones del saldo por pagar para la barra de composición: vencido y próximo a vencer son partes
 * del total, no se suman a él. Solo dibuja anchos; los importes mostrados siguen siendo los del servidor.
 * @param open
 * @param overdue
 * @param dueSoon
 * @returns Partes en centavos (como número) o null si no hay saldo.
 */
export const balanceComposition = (open: string, overdue: string, dueSoon: string): BalanceComposition | null => {
  const total = toMinor(open) ?? BigInt(0)
  if (total <= BigInt(0)) {return null}
  const late = toMinor(overdue) ?? BigInt(0)
  const soon = toMinor(dueSoon) ?? BigInt(0)
  const rest = total - late - soon
  return { overdue: Number(late), dueSoon: Number(soon), rest: Number(rest > BigInt(0) ? rest : BigInt(0)) }
}
