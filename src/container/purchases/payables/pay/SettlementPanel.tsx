'use client'

import type { SupplierSettlementOptionKind, SupplierSettlementQuote } from 'npm-pkg-hook'
import { OptionCards } from 'pkg-components'

import { parseMoney } from '../advance-applications'
import { fromMinor } from '../allocation'
import { ErrorState } from '../components/SectionState'
import { money } from '../format'
import { describeOption } from '../settlement'
import styles from './pay.module.css'

interface SettlementPanelProps {
  quote: SupplierSettlementQuote | null
  loading: boolean
  errorMessage: string | null
  value: SupplierSettlementOptionKind | null
  disabled: boolean
  onChoose: (kind: SupplierSettlementOptionKind) => void
  onRetry: () => void
}

/**
 * Aparece cuando la caja no puede entregar el valor exacto. Muestra deuda, efectivo posible y diferencia, y pide
 * elegir: ninguna opción viene marcada. Las bloqueadas se ven con su razón.
 */
export const SettlementPanel = ({ quote, loading, errorMessage, value, disabled, onChoose, onRetry }: SettlementPanelProps) => {
  if (errorMessage) {return <ErrorState message={errorMessage} onRetry={onRetry} retrying={loading} />}
  if (!quote) {return <p className={styles.hint} role='status'>Calculando cómo se puede pagar este valor…</p>}
  const possible = (parseMoney(quote.amount) ?? BigInt(0)) - (parseMoney(quote.difference) ?? BigInt(0))
  return (
    <section aria-label='Diferencia de efectivo' className={styles.settlement}>
      <p className={styles.sectionTitle}>La caja no puede entregar {money(quote.amount)} exactos</p>
      <p className={styles.hint}>En efectivo solo se pueden entregar múltiplos de {money(quote.cashUnit)}.</p>
      <dl className={styles.settlementFacts}>
        <div><dt>Deuda en facturas</dt><dd>{money(quote.debt)}</dd></div>
        <div><dt>Valor más cercano en efectivo</dt><dd>{money(fromMinor(possible))}</dd></div>
        <div><dt>Diferencia</dt><dd>{money(quote.difference)}</dd></div>
      </dl>
      <OptionCards
        disabled={disabled}
        label='¿Cómo lo quieres pagar?'
        name='payment-settlement'
        onChange={onChoose}
        options={quote.options.map(option => {
          const text = describeOption(option)
          return { value: option.kind, icon: text.icon, title: text.title, description: option.available ? text.description : option.blockedReason ?? text.description, disabled: !option.available, badge: option.available ? undefined : 'No disponible' }
        })}
        value={value}
      />
    </section>
  )
}
