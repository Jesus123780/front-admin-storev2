import { getDateFormatter, toDate } from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

import type { ReportJob, ReportJobStatus } from './reports.types'

/** Label and tone of a report job status, rendered with the shared `StatusTag`. */
export interface StatusVisual {
  name: string
  tone: StatusTone
}

/**
 * Maps a report job status to its badge visual.
 *
 * @param status - Job status.
 * @returns The badge visual metadata.
 */
export const statusVisual = (status: ReportJobStatus): StatusVisual => {
  switch (status) {
    case 'PENDING':
      return { name: 'En cola', tone: 'pending' }
    case 'PROCESSING':
      return { name: 'Procesando', tone: 'progress' }
    case 'COMPLETED':
      return { name: 'Generado', tone: 'success' }
    case 'FAILED':
      return { name: 'Fallido', tone: 'failed' }
    case 'CANCELLED':
      return { name: 'Cancelado', tone: 'expired' }
    case 'EXPIRED':
      return { name: 'Expirado', tone: 'expired' }
    default:
      return { name: String(status), tone: 'expired' }
  }
}

/**
 * Formats a Date into a `YYYY-MM-DD` calendar string in local time, for the
 * export request payload.
 *
 * @param date - The date to format.
 * @returns The `YYYY-MM-DD` string.
 */
export const toYMD = (date: Date): string => {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Formats an ISO datetime string into a short local date-time for display.
 *
 * @param iso - ISO string or null.
 * @returns A short, human-readable date-time, or an em dash when missing.
 */
export const formatDateTime = (iso?: string | null): string =>
  getDateFormatter().formatDateIntl(iso, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }, { fallback: '—' })

/** Day, short month and time, for secondary hints inside narrow table cells. */
export const formatShortDateTime = (iso?: string | null): string =>
  getDateFormatter().formatDateIntl(iso, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }, { fallback: '—' })

/**
 * Formats a duration in milliseconds into a compact human string.
 *
 * @param ms - Duration in milliseconds or null.
 * @returns A compact duration (e.g. `3s`, `1m 20s`), or an em dash.
 */
export const formatDuration = (ms?: number | null): string => {
  if (ms == null || !Number.isFinite(ms) || ms < 0) {return '—'}
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 60) {return `${totalSeconds} s`}
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes} min ${seconds} s`
}

/** Civil dates in the report payload must not shift through the browser timezone. */
export const formatReportPeriod = (start: string, end: string): string => {
  const formatter = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const from = new Date(`${start}T00:00:00Z`)
  const to = new Date(`${end}T00:00:00Z`)
  return Number.isFinite(from.getTime()) && Number.isFinite(to.getTime()) && from <= to
    ? formatter.formatRange(from, to)
    : `${start} – ${end}`
}

export const reportStatus = (job: ReportJob, now: number): ReportJobStatus => {
  const expiry = toDate(job.expiresAt)
  return job.status === 'COMPLETED' && expiry && expiry.getTime() <= now ? 'EXPIRED' : job.status
}

export const isDownloadable = (job: ReportJob, now: number): boolean => reportStatus(job, now) === 'COMPLETED' && Boolean(job.fileName)

/**
 * Earliest future expiry among downloadable jobs.
 *
 * @param jobs - Recent jobs.
 * @param now - Current epoch milliseconds.
 * @returns Epoch milliseconds of the next expiry, or null when none is pending.
 */
export const nextExpiry = (jobs: ReportJob[], now: number): number | null => {
  let next: number | null = null
  for (const job of jobs) {
    if (!isDownloadable(job, now)) continue
    const time = toDate(job.expiresAt)?.getTime()
    if (time !== undefined && Number.isFinite(time) && (next === null || time < next)) next = time
  }
  return next
}
