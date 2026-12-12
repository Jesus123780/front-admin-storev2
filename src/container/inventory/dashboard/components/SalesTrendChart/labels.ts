import type { SalesTrendGranularity } from 'npm-pkg-hook'

/**
 * Labels for trend buckets.
 *
 * A bucket key is already a calendar value of the business timezone
 * (`yyyy-MM-ddTHH:00`, `yyyy-MM-dd` or `yyyy-MM`). It is formatted as a plain
 * calendar value (UTC fields), so the browser timezone can never shift it to
 * another day or hour.
 */

const BUCKET = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T(\d{2}):\d{2})?$/

const parse = (bucket: string): Date | null => {
  const match = BUCKET.exec(bucket ?? '')
  if (!match) {return null}
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3] ?? '1'), Number(match[4] ?? '0')))
  return Number.isNaN(date.getTime()) ? null : date
}

const format = (date: Date, locale: string, options: Intl.DateTimeFormatOptions): string => {
  try {
    return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(date)
  } catch {
    return ''
  }
}

/**
 * Short axis label of a bucket.
 *
 * @param bucket - Bucket key returned by the API.
 * @param granularity - Series granularity.
 * @param locale - BCP-47 locale.
 * @returns e.g. "09:00", "05 dic", "dic".
 */
export const bucketAxisLabel = (bucket: string, granularity: SalesTrendGranularity, locale: string): string => {
  const date = parse(bucket)
  if (!date) {return bucket}
  switch (granularity) {
    case 'hour':
      return format(date, locale, { hour: '2-digit', minute: '2-digit', hour12: false }) || bucket
    case 'month':
      return format(date, locale, { month: 'short' }) || bucket
    default:
      return format(date, locale, { day: '2-digit', month: 'short' }) || bucket
  }
}

/**
 * Full tooltip label of a bucket, stating the span it covers.
 *
 * @param bucket - Bucket key returned by the API.
 * @param granularity - Series granularity.
 * @param locale - BCP-47 locale.
 * @returns e.g. "sáb, 05 dic · 09:00 – 10:00", "Semana del 30 nov", "diciembre de 2026".
 */
export const bucketTooltipLabel = (bucket: string, granularity: SalesTrendGranularity, locale: string): string => {
  const date = parse(bucket)
  if (!date) {return bucket}
  const day = format(date, locale, { weekday: 'short', day: '2-digit', month: 'short' })
  switch (granularity) {
    case 'hour': {
      const from = format(date, locale, { hour: '2-digit', minute: '2-digit', hour12: false })
      const to = format(new Date(date.getTime() + 3_600_000), locale, { hour: '2-digit', minute: '2-digit', hour12: false })
      return `${day} · ${from} – ${to}`
    }
    case 'week': {
      const end = new Date(date.getTime() + 6 * 86_400_000)
      return `Semana del ${format(date, locale, { day: '2-digit', month: 'short' })} al ${format(end, locale, { day: '2-digit', month: 'short' })}`
    }
    case 'month':
      return format(date, locale, { month: 'long', year: 'numeric' }) || bucket
    default:
      return format(date, locale, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) || bucket
  }
}

/**
 * Readable label of a calendar range returned by the API (UTC instants).
 *
 * @param startAt - Inclusive start (ISO UTC).
 * @param endAt - Exclusive end (ISO UTC).
 * @param timezone - Business timezone.
 * @param locale - BCP-47 locale.
 * @returns e.g. "05 dic 2026" or "01 dic 2026 – 31 dic 2026".
 */
export const rangeLabel = (startAt: string, endAt: string, timezone: string, locale: string): string => {
  const start = new Date(startAt)
  // The end is exclusive: the last included day is the one before it.
  const end = new Date(new Date(endAt).getTime() - 1)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return ''}
  const options: Intl.DateTimeFormatOptions = { timeZone: timezone, day: '2-digit', month: 'short', year: 'numeric' }
  try {
    const formatter = new Intl.DateTimeFormat(locale, options)
    const from = formatter.format(start)
    const to = formatter.format(end)
    return from === to ? from : `${from} – ${to}`
  } catch {
    return ''
  }
}

/**
 * Whole days covered by a range.
 *
 * @param startAt - Inclusive start (ISO UTC).
 * @param endAt - Exclusive end (ISO UTC).
 * @returns Number of days (0 when invalid).
 */
export const rangeDays = (startAt?: string, endAt?: string): number => {
  const span = Date.parse(endAt ?? '') - Date.parse(startAt ?? '')
  return Number.isFinite(span) && span > 0 ? Math.round(span / 86_400_000) : 0
}
