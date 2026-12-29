import type { SalesMetricId, SalesMetricUnit, SalesTrendGranularity } from 'npm-pkg-hook'
import { TREND_COLORS } from 'pkg-components'

type Dash = 'solid' | 'dashed' | 'dotted'

/**
 * Visual identity of each sales indicator. Color follows the indicator, never
 * its position, and the stroke pattern backs it up so identity does not depend
 * on color alone.
 */
export const METRIC_STYLE: Record<SalesMetricId, { color: string, dash: Dash }> = {
  net: { color: TREND_COLORS.green, dash: 'solid' },
  gross: { color: TREND_COLORS.blue, dash: 'dashed' },
  refunds: { color: TREND_COLORS.red, dash: 'dotted' },
  discounts: { color: TREND_COLORS.amber, dash: 'dashed' },
  netExTax: { color: TREND_COLORS.navy, dash: 'solid' },
  taxes: { color: TREND_COLORS.violet, dash: 'dotted' },
  tips: { color: TREND_COLORS.pink, dash: 'dashed' },
  delivery: { color: TREND_COLORS.sky, dash: 'dotted' },
  orders: { color: TREND_COLORS.slate, dash: 'solid' },
  units: { color: TREND_COLORS.sky, dash: 'dashed' },
  averageTicket: { color: TREND_COLORS.navy, dash: 'solid' },
  refundRate: { color: TREND_COLORS.red, dash: 'solid' },
  cogs: { color: TREND_COLORS.slate, dash: 'solid' },
  grossProfit: { color: TREND_COLORS.sky, dash: 'solid' }
}

export const PREVIOUS_SERIES_ID = 'previous'

export const PREVIOUS_STYLE: { color: string, dash: Dash } = { color: TREND_COLORS.muted, dash: 'dashed' }

export type GranularityChoice = SalesTrendGranularity | 'auto'

/** Longest range (days) each granularity may cover; mirrors the server caps. */
const MAX_DAYS: Record<SalesTrendGranularity, number> = { hour: 7, day: 366, week: 1098, month: 3660 }

/** Shortest range (days) for which a granularity yields more than one point. */
const MIN_DAYS: Record<SalesTrendGranularity, number> = { hour: 1, day: 2, week: 14, month: 56 }

const GRANULARITY_LABEL: Record<GranularityChoice, string> = {
  auto: 'Auto',
  hour: 'Horas',
  day: 'Días',
  week: 'Semanas',
  month: 'Meses'
}

export const GRANULARITY_NAME: Record<SalesTrendGranularity, string> = {
  hour: 'por hora',
  day: 'por día',
  week: 'por semana',
  month: 'por mes'
}

/**
 * Granularity options for a range length, disabling the ones that would give
 * an unreadable or single-point series.
 *
 * @param days - Days covered by the period (0 = unknown: everything enabled).
 * @returns Options for the segmented control.
 */
export const granularityOptions = (days: number): Array<{ value: GranularityChoice, label: string, disabled?: boolean, hint?: string }> =>
  (['auto', 'hour', 'day', 'week', 'month'] as const).map((value) => {
    if (value === 'auto' || days === 0) {return { value, label: GRANULARITY_LABEL[value] }}
    const tooLong = days > MAX_DAYS[value]
    const tooShort = days < MIN_DAYS[value]
    return {
      value,
      label: GRANULARITY_LABEL[value],
      disabled: tooLong || tooShort,
      hint: tooLong
        ? 'El periodo es demasiado largo para este detalle'
        : tooShort ? 'El periodo es demasiado corto para este detalle' : undefined
    }
  })

/** One interval of each granularity ("Mejor día"). */
export const INTERVAL_NAME: Record<SalesTrendGranularity, string> = { hour: 'hora', day: 'día', week: 'semana', month: 'mes' }

export const FAMILY_LABEL: Record<SalesMetricUnit, string> = {
  money: 'Gráfica de dinero',
  count: 'Gráfica de cantidades',
  percent: 'Gráfica de porcentajes'
}
