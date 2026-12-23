import { numberFormat } from 'pkg-components'

export const TONE_ICON: Record<string, { icon: string, color: string }> = {
  info: { icon: 'IconCalendar', color: '--color-primary-red' },
  success: { icon: 'IconMiniCheck', color: '--color-feedback-success-dark' },
  warning: { icon: 'IconWarning', color: '--color-feedback-warning-dark' },
  danger: { icon: 'IconWarning', color: '--color-feedback-error-dark' }
}

/** Billing charges in COP whatever the currency of the store; numberFormat already adds the symbol. */
export const formatPrice = (cents: number): string =>
  String(numberFormat(Math.round(cents / 100), {
    currency: 'COP', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 0
  }) ?? '')
