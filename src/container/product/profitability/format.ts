import { numberFormat } from 'pkg-components'

import type { CopyFormat } from './profitabilityCopy'

/** Moneda y porcentaje con el formato numérico global del comercio. */
export const PROFIT_FORMAT: CopyFormat = {
  money: value => String(numberFormat(value) ?? ''),
  percent: value => `${String(numberFormat(value, { style: 'decimal', minimumFractionDigits: 0, maximumFractionDigits: 2 }) ?? '')} %`
}

export const moneyOrDash = (value: number | null | undefined): string => (value === null || value === undefined ? '—' : PROFIT_FORMAT.money(value))
export const percentOrDash = (value: number | null | undefined): string => (value === null || value === undefined ? '—' : PROFIT_FORMAT.percent(value))
