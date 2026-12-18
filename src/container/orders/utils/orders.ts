import { getDateFormatter } from 'npm-pkg-hook'
import { numberFormat } from 'pkg-components/utils'

import type {
  DateRangeValue,
  OrderRecord,
  OrdersPreset,
  OrdersSort,
  OrderStatusType
} from '../types'

/** Display-only fallback; server statusTypes wins whenever it is available. */
export const FALLBACK_ORDER_STATUSES: OrderStatusType[] = [
  {
      idStatus: '0', name: 'ESPERA', priority: 0, state: 0, color: '#282828', backgroundColor: '#E0E0E0', description: 'Pendiente de aceptación',
      createdAt: '',
      updatedAt: ''
  },
  {
      idStatus: '1', name: 'ACEPTADA', priority: 1, state: 1, color: '#3F3F3F', backgroundColor: '#FFF4C2', description: 'Aceptada por el comercio',
      createdAt: '',
      updatedAt: ''
  },
  {
      idStatus: '2', name: 'EN PROCESO', priority: 2, state: 2, color: '#FFFFFF', backgroundColor: '#F29E4C', description: 'En preparación',
      createdAt: '',
      updatedAt: ''
  },
  {
      idStatus: '3', name: 'LISTOS', priority: 3, state: 3, color: '#FFFFFF', backgroundColor: '#D8A635', description: 'Lista para entregar',
      createdAt: '',
      updatedAt: ''
  },
  {
      idStatus: '4', name: 'CONCLUIDA', priority: 4, state: 4, color: '#1F7A39', backgroundColor: '#CFF8DA', description: 'Venta concluida',
      createdAt: '',
      updatedAt: ''
  },
  {
      idStatus: '5', name: 'RECHAZADA', priority: 5, state: 5, color: '#A43535', backgroundColor: '#F9D5D5', description: 'Orden rechazada',
      createdAt: '',
      updatedAt: ''
  }
]

/** Money with the shared formatter of pkg-components (`numberFormat`: COP currency, es-CO). */
export function formatCOP(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(numberFormat(value)) : '—'
}

/** Backend sends `2026-11-18 06:56:23.341 -0500`; normalize for Safari. */
export function parseOrderDate(value?: string | null): Date | null {
  if (!value) {return null}
  const normalized = value.trim().replace(
    /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2}(?:\.\d+)?)\s*([+-]\d{2})(\d{2})$/,
    '$1T$2$3:$4'
  )
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function formatOrderDate(value?: string | null): string {
  const date = parseOrderDate(value)
  return date ? getDateFormatter().formatDateTime(date) : 'Fecha no disponible'
}

export function formatOrderTime(value?: string | null): string {
  const date = parseOrderDate(value)
  return date ? getDateFormatter().formatTime(date) : '—'
}

export function orderAmount(order: OrderRecord): number | null {
  const preferred = order.financials?.payableTotal
  if (typeof preferred === 'number' && Number.isFinite(preferred)) {return preferred}
  const fallback = order.totalProductsPrice ?? order.netTotal
  return typeof fallback === 'number' && Number.isFinite(fallback) ? fallback : null
}

export function clientName(order: OrderRecord): string | null {
  const first = order.client?.clientName?.trim() || ''
  const last = order.client?.clientLastName?.trim() || ''
  if (!first) {return last || null}
  if (!last || first.toLocaleLowerCase().endsWith(last.toLocaleLowerCase())) {return first}
  return `${first} ${last}`
}

export function orderItemsCount(order: OrderRecord): number | null {
  if (!Array.isArray(order.shoppingCarts)) {return null}
  return order.shoppingCarts.reduce((total, item) => total + (Number(item.cantProducts) || 0), 0)
}

export function orderStatusName(order: OrderRecord, statuses: OrderStatusType[]): string {
  const nested = typeof order.statusOrder === 'string'
    ? order.statusOrder
    : order.statusOrder?.name
  const direct = typeof order.status === 'string' ? order.status : undefined
  const numeric = typeof order.status === 'number' ? order.status : undefined
  const name = (nested ?? direct ?? '').trim()
  if (name) {
    const match = statuses.find(status => status.name.toLocaleLowerCase() === name.toLocaleLowerCase())
    return match?.name ?? name
  }
  if (typeof numeric === 'number') {return statuses.find(status => status.state === numeric)?.name ?? 'SIN ESTADO'}
  return 'SIN ESTADO'
}

export function sortStatusTypes(statuses: OrderStatusType[]): OrderStatusType[] {
  return [...statuses].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name, 'es'))
}

export function normalizeStatusTypes(input: unknown): OrderStatusType[] {
  if (!Array.isArray(input)) {return FALLBACK_ORDER_STATUSES}
  const normalized = input.filter((s): s is OrderStatusType => {
    if (!s || typeof s !== 'object') {return false}
    const record = s as Record<string, unknown>
    return typeof record.name === 'string' && typeof record.state === 'number'
  }).map(s => ({
    ...s,
    idStatus: String(s.idStatus ?? s.state),
    color: s.color || '#282828',
    backgroundColor: s.backgroundColor || '#F5F5F5',
    priority: Number.isFinite(s.priority) ? s.priority : s.state
  }))
  return normalized.length ? sortStatusTypes(normalized) : FALLBACK_ORDER_STATUSES
}

export function extractOrders(payload: unknown): OrderRecord[] | null {
  if (!payload || typeof payload !== 'object') {return null}
  const record = payload as Record<string, unknown>
  const data = record.data && typeof record.data === 'object' ? record.data as Record<string, unknown> : record
  const list = data.getAllSalesStore
  if (!Array.isArray(list)) {return null}
  return list.filter((order): order is OrderRecord => Boolean(order && typeof order === 'object' && typeof order.pCodeRef === 'string'))
}

export function extractSale(payload: unknown): { order: OrderRecord | null; error?: string } {
  if (!payload || typeof payload !== 'object') {return { order: null, error: 'No se recibió información de la orden.' }}
  const response = payload as Record<string, unknown>
  if (response.error) {return { order: null, error: 'No fue posible consultar la orden.' }}
  const body = response.data && typeof response.data === 'object' ? response.data as Record<string, unknown> : response
  const result = body.getOneSalesStore
  if (!result || typeof result !== 'object') {return { order: null, error: 'La respuesta de la orden no es válida.' }}
  const sale = result as Record<string, unknown>
  if (sale.success === false) {return { order: null, error: typeof sale.message === 'string' ? sale.message : 'No fue posible consultar la orden.' }}
  const order = sale.data
  if (!order || typeof order !== 'object' || typeof (order as OrderRecord).pCodeRef !== 'string') {
    return { order: null, error: 'No encontramos información para esta orden.' }
  }
  return { order: order as OrderRecord }
}

export function applyOrderFilters(
  orders: OrderRecord[], statuses: OrderStatusType[], search: string,
  selectedStatuses: string[], sort: OrdersSort
): OrderRecord[] {
  const query = search.trim().toLocaleLowerCase('es')
  return orders.filter(order => {
    if (selectedStatuses.length && !selectedStatuses.includes(orderStatusName(order, statuses))) {return false}
    if (!query) {return true}
    return [order.pCodeRef, clientName(order), order.paymentMethod?.name, order.store?.description]
      .some(value => value?.toLocaleLowerCase('es').includes(query))
  }).sort((a, b) => {
    if (sort === 'manual') {return 0}
    if (sort === 'amount-asc' || sort === 'amount-desc') {
      const delta = (orderAmount(a) ?? -1) - (orderAmount(b) ?? -1)
      return sort === 'amount-asc' ? delta : -delta
    }
    const delta = (parseOrderDate(a.createdAt)?.getTime() ?? 0) - (parseOrderDate(b.createdAt)?.getTime() ?? 0)
    return sort === 'oldest' ? delta : -delta
  })
}



/** Store timezone (StoreSettings → DateFormatProvider); falls back to the formatter default. */
const storeTimeZone = (): string => getDateFormatter().settings.timezone

const zonedParts = (date: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(date)
  const get = (type: string): number => Number(parts.find(part => part.type === type)?.value)

  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') }
}

/** Offset of `timeZone` at `date`, in ms (local wall clock − UTC). */
const zoneOffset = (date: Date, timeZone: string): number => {
  const p = zonedParts(date, timeZone)

  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000
}

/** UTC instant of local midnight of a calendar day in `timeZone` (DST-safe: offset re-evaluated at the result). */
function zonedDayStart (year: number, month: number, day: number, timeZone: string): Date {
  const wall = Date.UTC(year, month - 1, day)
  const first = wall - zoneOffset(new Date(wall), timeZone)

  return new Date(wall - zoneOffset(new Date(first), timeZone))
}

/** Next calendar day (handles month/year ends through Date.UTC normalisation). */
const nextDay = (year: number, month: number, day: number) => {
  const d = new Date(Date.UTC(year, month - 1, day + 1))

  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}
const addDays = (year: number, month: number, day: number, delta: number) => {
  const d = new Date(Date.UTC(year, month - 1, day + delta))

  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}

/**
 * Date range of a preset, in the STORE timezone: "Hoy" is the store's calendar day,
 * not the browser's nor the server's. Inclusive: [start, next start − 1 ms].
 */
export function presetRange (
  preset: Exclude<OrdersPreset, 'custom'>,
  now = new Date(),
  timeZone: string = storeTimeZone()
): DateRangeValue {
  const today = zonedParts(now, timeZone)
  const endOf = (y: number, m: number, d: number) => {
    const next = nextDay(y, m, d)
    return new Date(zonedDayStart(next.year, next.month, next.day, timeZone).getTime() - 1)
  }
  if (preset === 'yesterday') {
    const y = addDays(today.year, today.month, today.day, -1)
    return { fromDate: zonedDayStart(y.year, y.month, y.day, timeZone), toDate: endOf(y.year, y.month, y.day) }
  }
  const days = preset === '7days' ? 7 : preset === '30days' ? 30 : 1
  const first = addDays(today.year, today.month, today.day, -(days - 1))

  return {
    fromDate: zonedDayStart(first.year, first.month, first.day, timeZone),
    toDate: endOf(today.year, today.month, today.day)
  }
}

/** YYYY-MM-DD of `date` in the store timezone (for date inputs). */
export function localDateInput (date: Date, timeZone: string = storeTimeZone()): string {
  const { year, month, day } = zonedParts(date, timeZone)

  return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
}

/** Start (or end, inclusive) of a YYYY-MM-DD day in the store timezone; Invalid Date for bad input. */
export function fromDateInput (value: string, end: boolean, timeZone: string = storeTimeZone()): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) { return new Date(NaN) }
  const [year, month, day] = value.split('-').map(Number)
  const start = zonedDayStart(year, month, day, timeZone)
  if (localDateInput(start, timeZone) !== value) { return new Date(NaN) }
  if (!end) { return start }
  const next = nextDay(year, month, day)

  return new Date(zonedDayStart(next.year, next.month, next.day, timeZone).getTime() - 1)
}

const PICKER_PRESETS: Readonly<Record<string, Exclude<OrdersPreset, 'custom'>>> = {
  today: 'today',
  yesterday: 'yesterday',
  last7: '7days',
  last30: '30days'
}

/**
 * Range of a date-picker selection (browser-local calendar dates) in the STORE timezone.
 * Known presets reuse `presetRange` so "Hoy" stays the store's day.
 */
export function pickerToRange (
  preset: string,
  startDate: Date,
  endDate: Date,
  now = new Date(),
  timeZone: string = storeTimeZone()
): DateRangeValue {
  const known = PICKER_PRESETS[preset]
  if (known !== undefined) { return presetRange(known, now, timeZone) }
  const day = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')

  return { fromDate: fromDateInput(day(startDate), false, timeZone), toDate: fromDateInput(day(endDate), true, timeZone) }
}

/** Store-timezone range as browser-local calendar dates (date-picker value). */
export function rangeToPickerDates (range: DateRangeValue, timeZone: string = storeTimeZone()): { startDate: Date, endDate: Date } {
  const toLocal = (date: Date) => {
    const [year, month, day] = localDateInput(date, timeZone).split('-').map(Number)
    return new Date(year, month - 1, day)
  }

  return { startDate: toLocal(range.fromDate), endDate: toLocal(range.toDate) }
}
