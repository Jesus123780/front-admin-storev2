import type { SupplierPayableBucket } from 'npm-pkg-hook'
import { formatExactMoney, formatNumber } from 'pkg-components'

import { parseMoney } from './advance-applications'

/**
 * Importe exacto del backend (texto decimal) o en centavos (bigint), con el formato y la moneda del comercio y
 * siempre con dos decimales («$ 190.400,00»). Un valor desconocido se muestra «—», nunca «$ 0,00».
 */
export const money = (value: string | bigint | null | undefined): string => formatExactMoney(value ?? null)

/** Participación (0–100, hasta dos decimales) con el separador decimal del comercio. */
export const percent = (share: number): string => `${formatNumber(share, { maximumFractionDigits: 1 })}%`

export const minorOf = (value: string | null | undefined): bigint => (value ? parseMoney(value) ?? BigInt(0) : BigInt(0))

export const isZero = (value: string | null | undefined): boolean => minorOf(value) === BigInt(0)

export const initials = (name: string | null | undefined): string => {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase()
}

export const METHOD_LABEL: Readonly<Record<'CASH' | 'BANK', string>> = { CASH: 'Efectivo de caja', BANK: 'Transferencia / banco' }

/** Tramos de antigüedad: etiqueta, descripción y color progresivo (neutro → cálido). */
export const AGING_BUCKETS = [
  { key: 'current', bucket: 'CURRENT', label: 'Al día', description: 'Aún no vence', color: 'var(--ap-age-0)' },
  { key: 'days1to30', bucket: 'D1_30', label: '1–30 días', description: 'Vencido hace 1 a 30 días', color: 'var(--ap-age-1)' },
  { key: 'days31to60', bucket: 'D31_60', label: '31–60 días', description: 'Vencido hace 31 a 60 días', color: 'var(--ap-age-2)' },
  { key: 'days61to90', bucket: 'D61_90', label: '61–90 días', description: 'Vencido hace 61 a 90 días', color: 'var(--ap-age-3)' },
  { key: 'over90', bucket: 'OVER_90', label: 'Más de 90 días', description: 'Vencido hace más de 90 días', color: 'var(--ap-age-4)' }
] as const satisfies ReadonlyArray<{ key: string, bucket: SupplierPayableBucket, label: string, description: string, color: string }>

/** Filtros rápidos de la tabla. Los tramos específicos (1–30, 31–60…) se eligen en la gráfica de antigüedad. */
export const QUICK_FILTERS: ReadonlyArray<{ value: SupplierPayableBucket | 'ALL', label: string }> = [
  { value: 'ALL', label: 'Todos' },
  { value: 'OVERDUE', label: 'Vencidos' },
  { value: 'CURRENT', label: 'Al día' },
  { value: 'ADVANCES', label: 'Con anticipos' },
  { value: 'UNRECONCILED', label: 'Con diferencias' }
]

/** Nombre del filtro activo, sea rápido o un tramo de la gráfica. */
export const bucketLabel = (bucket: SupplierPayableBucket): string =>
  AGING_BUCKETS.find(item => item.bucket === bucket)?.label ?? QUICK_FILTERS.find(item => item.value === bucket)?.label ?? bucket

/** Días de vencimiento respecto a hoy (Bogotá); positivo = vencida. */
export const daysLate = (dueDate: string, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bogota' })): number =>
  Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000)

export const dueLabel = (dueDate: string): { text: string, late: boolean } => {
  const late = daysLate(dueDate)
  if (late > 0) {return { text: `Vencida hace ${late} ${late === 1 ? 'día' : 'días'}`, late: true }}
  if (late === 0) {return { text: 'Vence hoy', late: false }}
  return { text: `Vence en ${-late} ${late === -1 ? 'día' : 'días'}`, late: false }
}
