import { resolveSalesPeriodRange, toLocalYMD } from 'npm-pkg-hook'

const DAY = /^(\d{4})-(\d{2})(?:-(\d{2}))?/

const addDays = (ymd: string, days: number): string => {
  const [year, month, day] = ymd.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

/** First and last calendar day covered by a bucket (a week starts on its Monday key, a month is complete). */
const daysOf = (bucket: string, granularity: string): { from: string, to: string } | null => {
  const match = DAY.exec(bucket)
  if (!match) {return null}
  if (granularity === 'month') {return resolveSalesPeriodRange('thisMonth', `${match[1]}-${match[2]}-01`)}
  const from = `${match[1]}-${match[2]}-${match[3] ?? '01'}`
  return { from, to: granularity === 'week' ? addDays(from, 6) : from }
}

/**
 * Calendar range of a stretch selected in the chart, never wider than the period on screen (the first
 * and last week or month of a period are usually cut by it).
 *
 * @param stretch - First and last selected bucket keys and their granularity.
 * @param stretch.first - First bucket key.
 * @param stretch.last - Last bucket key.
 * @param stretch.granularity - Granularity of the series.
 * @param range - Range of the series, as returned by the API (exclusive end).
 * @returns Inclusive dates, or null when the stretch is the whole period.
 */
export const zoomRange = (
  stretch: { first: string, last: string, granularity: string },
  range: { startAt: string, endAt: string, timezone: string }
): { from: string, to: string } | null => {
  const first = daysOf(stretch.first, stretch.granularity)
  const last = daysOf(stretch.last, stretch.granularity)
  if (!first || !last) {return null}
  const start = toLocalYMD(new Date(range.startAt), range.timezone)
  const end = toLocalYMD(new Date(new Date(range.endAt).getTime() - 1), range.timezone)
  const from = first.from < start ? start : first.from
  const to = last.to > end ? end : last.to
  return from > to || (from === start && to === end) ? null : { from, to }
}
