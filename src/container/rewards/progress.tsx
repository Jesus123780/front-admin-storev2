import { NumberFormat } from 'pkg-components/stories/atoms/NumberFormat'
import type { ReactNode } from 'react'

import styles from './styles.module.css'

const wholeNumber = new Intl.NumberFormat('es-CO')
const dateFormat = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric' })

export const displayInteger = (value?: string | number): string =>
  value !== undefined && /^-?\d+$/.test(String(value)) ? wholeNumber.format(BigInt(value)) : '—'

export const displayDate = (value: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? '—' : dateFormat.format(date)
}

const monthFormat = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'America/Bogota' })
/** "2026-11-01T05:00:00Z" → "noviembre de 2026" (Bogotá). */
export const displayMonth = (value: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? '—' : monthFormat.format(date)
}

export function latestClosedMonth(now = new Date()): string {
  const local = new Date(now.getTime() - 5 * 60 * 60_000)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
}

function reading(value: unknown, money: boolean): ReactNode {
  if (typeof value !== 'string' || !/^\d{1,30}$/.test(value)) { return '—' }
  return money ? <NumberFormat value={BigInt(value)} currency='COP' /> : displayInteger(value)
}

function renderExplanation(node: unknown, depth = 0): ReactNode {
  if (typeof node !== 'object' || node === null || depth > 8) { return null }
  const entry = node as Record<string, unknown>
  if ((entry.kind === 'all' || entry.kind === 'any') && Array.isArray(entry.children)) {
    return (
      <div className={styles.tree}>
        <p>{entry.kind === 'all' ? 'Todas las condiciones' : 'Al menos una condición'}</p>
        <ul>{entry.children.map((child: unknown, index: number) => <li key={index}>{renderExplanation(child, depth + 1)}</li>)}</ul>
      </div>
    )
  }
  if (entry.kind !== 'condition') { return null }
  const money = entry.unit === 'COP_minor'
  return (
    <div className={styles.condition}>
      <strong>{entry.metric === 'sales.net.amount' ? 'Venta neta de mercancía' : entry.metric === 'sales.effective.count' ? 'Ventas efectivas' : 'Condición'}</strong>
      <span>{reading(entry.actual, money)} · Meta {reading(entry.expected, money)}</span>
      <span>{entry.matched === true ? 'Cumplida' : entry.matched === false ? 'No alcanzada' : 'Pendiente de datos'}</span>
    </div>
  )
}

export function RewardsExplanation({ value }: { value: string }) {
  try {
    if (value.length > 64_000) { return <p className={styles.muted}>Desglose no disponible.</p> }
    return renderExplanation(JSON.parse(value))
  } catch {
    return <p className={styles.muted}>Desglose no disponible.</p>
  }
}
