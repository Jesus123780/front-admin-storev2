import {
 AmountInput, getCurrencySymbol, numberFormat 
} from 'pkg-components'
import React, { useId, useState } from 'react'

import styles from './styles.module.css'
import { suggestedTipAmount, suggestedTipPercent } from './tip'

type Choice = 'none' | 'suggested' | 'custom'

interface TipFieldProps {
  /** Propina actual del estado de la venta (useSales). */
  tip: number
  /** Neto de mercancía (consumo) sobre el que se calcula la sugerida. */
  consumption: number
  /** `suggestedTipPercent` de la configuración. */
  configuredPercent: unknown
  onTipChange: (value: number) => boolean
  disabled?: boolean
}

/**
 * Propina voluntaria (Ley 1935): por defecto 0; el cliente elige sin propina, la sugerida (≤ 10 %) u otro monto.
 * Va aparte del total y del impuesto: no forma parte de la base.
 * @param props props del campo.
 * @returns control de la propina.
 */
export const TipField = ({ tip, consumption, configuredPercent, onTipChange, disabled = false }: TipFieldProps) => {
  const id = useId()
  const percent = suggestedTipPercent(configuredPercent)
  const suggested = suggestedTipAmount(consumption, percent)
  const [choice, setChoice] = useState<Choice>(tip > 0 ? 'custom' : 'none')
  const active: Choice = tip === 0 && choice !== 'custom' ? 'none' : choice
  const select = (next: Choice) => {
    setChoice(next)
    if (next === 'none') {onTipChange(0)}
    if (next === 'suggested') {onTipChange(suggested)}
  }
  const chip = (value: Choice, label: string) => (
    <button type='button' aria-pressed={active === value} disabled={disabled}
      className={`${styles.chip} ${active === value ? styles.chipActive : ''}`} onClick={() => select(value)}>{label}</button>
  )
  return (
    <div>
      <div className={styles.options} role='group' aria-label='Propina voluntaria'>
        {chip('none', 'Sin propina')}
        {percent > 0 && suggested > 0 && chip('suggested', `Sugerida ${percent} % · ${numberFormat(suggested)}`)}
        {chip('custom', 'Otro monto')}
      </div>
      {active === 'custom' && (
        <AmountInput id={id} name='tip' autoComplete='off' prefix={getCurrencySymbol()} allowDecimals allowNegativeValue={false}
          decimalsLimit={2} decimalScale={2} formatValueOnBlur={false} disabled={disabled} maxLength={24}
          aria-label='Monto de la propina'
          onValueChange={(value: unknown, _name: unknown, details?: { float?: number | null }) => {
            const numeric = details?.float ?? (typeof value === 'number' ? value : null)
            onTipChange(typeof numeric === 'number' && Number.isFinite(numeric) && numeric >= 0 ? numeric : 0)
          }} />
      )}
      <div className={styles.line}><span>Propina (voluntaria)</span><strong>{numberFormat(tip)}</strong></div>
      {tip > consumption && <p role='alert' className={styles.hint}>La propina no puede superar el valor de la venta.</p>}
      <p className={styles.hint}>Se pregunta al cliente; puede cambiarla o eliminarla. No hace parte de la base ni del impuesto.</p>
    </div>
  )
}
