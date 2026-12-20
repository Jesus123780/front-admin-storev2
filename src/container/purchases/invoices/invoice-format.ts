import { formatExactMoney, getNumberLocale } from 'pkg-components'

/** Ventana de «próximo a vencer»: la misma que usa el resumen del servidor (DUE_SOON_DAYS). */
export const DUE_SOON_DAYS = 7

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** Fecha de hoy en el calendario del negocio (America/Bogota), AAAA-MM-DD. */
export const businessToday = (now: Date = new Date()): string => now.toLocaleDateString('sv-SE', { timeZone: 'America/Bogota' })

const parseDay = (value: string): Date | null => {
  const match = ISO_DAY.exec(value ?? '')
  if (!match) {return null}
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Día, mes abreviado y año opcional a partir de las partes del locale (sin los conectores «de» ni el punto
 * de la abreviatura), para que «2026-12-18» se lea «18 dic» en cualquier locale.
 * @param value AAAA-MM-DD
 * @param withYear
 * @returns Fecha corta o el valor original si no es válido.
 */
const formatDay = (value: string, withYear: boolean): string => {
  const date = parseDay(value)
  if (!date) {return value || '—'}
  try {
    const parts = new Intl.DateTimeFormat(getNumberLocale(), { timeZone: 'UTC', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).formatToParts(date)
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? ''
    return [part('day'), part('month').replace('.', ''), withYear ? part('year') : ''].filter(Boolean).join(' ')
  } catch {
    return value
  }
}

/** «18 dic». Fechas de calendario: nunca se desplazan por la zona horaria del navegador. */
export const shortDate = (value: string): string => formatDay(value, false)

/** «18 dic 2026». */
export const mediumDate = (value: string): string => formatDay(value, true)

/** Días calendario de `from` a `to` (negativo si `to` es anterior). */
export const daysBetween = (from: string, to: string): number => {
  const start = parseDay(from)
  const end = parseDay(to)
  if (!start || !end) {return 0}
  return Math.round((end.getTime() - start.getTime()) / 86_400_000)
}

/** `issueDate` + `days`, igual que `dueDateOf` del backend. */
export const addDays = (value: string, days: number): string => {
  const date = parseDay(value)
  if (!date) {return ''}
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Importe exacto del backend (texto decimal) con la moneda global; sin centavos cuando son cero. */
export const money = (value: string | null | undefined): string => formatExactMoney(value ?? null, { hideZeroCents: true })

/** «FE-1001» o «1001». */
export const documentLabel = (prefix: string | null | undefined, number: string): string => [prefix, number].filter(Boolean).join('-')

/** Texto decimal del backend → centavos exactos. Formato inválido → null. */
export const toMinor = (value: string | null | undefined): bigint | null => {
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(`${value ?? ''}`.trim())
  if (!match) {return null}
  const minor = BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? '').padEnd(2, '0'))
  return match[1] ? -minor : minor
}

export type DueTone = 'overdue' | 'soon' | 'current' | 'settled' | 'voided'

export interface DueInfo {
  tone: DueTone
  /** Texto corto para la tabla: «Vencida hace 3 d», «Vence hoy», «En 5 d». */
  label: string
  /** Días hasta el vencimiento (negativo = vencida). */
  days: number
}

type InvoiceAmounts = { status: string, balance: string, paid: string, credited: string, dueDate: string }

/**
 * Texto de una factura saldada: «Acreditada» si se saldó solo con notas crédito, «Pagada» si hubo pagos.
 * @param invoice
 * @param invoice.paid
 * @param invoice.credited
 * @returns Texto del estado saldado.
 */
const settledLabel = (invoice: { paid: string, credited: string }): 'Pagada' | 'Acreditada' =>
  (toMinor(invoice.paid) ?? BigInt(0)) <= BigInt(0) && (toMinor(invoice.credited) ?? BigInt(0)) > BigInt(0) ? 'Acreditada' : 'Pagada'

/**
 * Situación de vencimiento de una factura a `today`. Solo una factura registrada con saldo puede estar vencida.
 * @param invoice
 * @param today
 * @returns Tono y texto del indicador.
 */
export const dueInfo = (invoice: InvoiceAmounts, today: string): DueInfo => {
  const days = daysBetween(today, invoice.dueDate)
  if (invoice.status !== 'POSTED') {return { tone: 'voided', label: 'Anulada', days }}
  if ((toMinor(invoice.balance) ?? BigInt(0)) <= BigInt(0)) {return { tone: 'settled', label: settledLabel(invoice), days }}
  if (days < 0) {return { tone: 'overdue', label: `Vencida hace ${-days} d`, days }}
  if (days === 0) {return { tone: 'soon', label: 'Vence hoy', days }}
  if (days <= DUE_SOON_DAYS) {return { tone: 'soon', label: `Vence en ${days} d`, days }}
  return { tone: 'current', label: `En ${days} d`, days }
}

type PaymentStatus = { label: string, tone: 'success' | 'failed' | 'pending' | 'progress' }

/** En el detalle, el pago y el vencimiento se comunican por separado. */
export const paymentStatus = (invoice: InvoiceAmounts): PaymentStatus => {
  if (invoice.status !== 'POSTED') {return { label: 'Anulada', tone: 'failed' }}
  if ((toMinor(invoice.balance) ?? BigInt(0)) <= BigInt(0)) {return { label: settledLabel(invoice), tone: 'success' }}
  return (toMinor(invoice.paid) ?? BigInt(0)) > BigInt(0) ? { label: 'Abono parcial', tone: 'progress' } : { label: 'Por pagar', tone: 'pending' }
}

/** El listado conserva su indicador combinado, con prioridad para las vencidas. */
export const invoiceStatus = (invoice: InvoiceAmounts, today: string): PaymentStatus | { label: string, tone: 'expired' } =>
  dueInfo(invoice, today).tone === 'overdue' ? { label: 'Vencida', tone: 'expired' } : paymentStatus(invoice)

/** Solo los pagos cuentan para el progreso. Las notas crédito se muestran aparte. */
export const paymentProgress = (invoice: { paid: string, total: string }): number | null => {
  const paid = toMinor(invoice.paid)
  const total = toMinor(invoice.total)
  if (paid === null || total === null || total <= BigInt(0)) {return null}
  if (paid >= total) {return 100}
  // Redondea a una décima sin anunciar el 100 % mientras falte un centavo.
  const tenths = (paid * BigInt(1000) + total / BigInt(2)) / total
  return Math.max(0, Math.min(99.9, Number(tenths) / 10))
}

const hasCents = (value: string | bigint | null | undefined): boolean => {
  if (value === null || value === undefined) {return false}
  if (typeof value === 'bigint') {return value % BigInt(100) !== BigInt(0)}
  const match = /\.(\d+)$/.exec(value)
  return Boolean(match && /[1-9]/.test(match[1]))
}

/**
 * Formateador para un grupo de importes que se leen juntos (resumen, fila): si alguno tiene centavos, todos los
 * muestran, para que las cifras se alineen y no parezca que se perdió precisión.
 * @param values Importes decimales del backend (texto) o centavos (bigint).
 * @returns Función que formatea un importe con la moneda global.
 */
export const moneyGroup = (values: ReadonlyArray<string | bigint | null | undefined>) => {
  const hideZeroCents = !values.some(hasCents)
  return (value: string | bigint | null | undefined): string => formatExactMoney(value ?? null, { hideZeroCents })
}
