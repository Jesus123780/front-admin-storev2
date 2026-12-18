import {
 InputHooks, SegmentedControl, 
type SegmentedOption
} from 'pkg-components'
import { useEffect, useState } from 'react'

import { isPresetTerm, PAYMENT_TERM_PRESETS } from '../sections'
import styles from '../SupplierForm.module.css'

interface PaymentTermFieldProps {
  id: string
  value: string
  error?: string
  onChange: (value: string) => void
  onBlur: () => void
}

const CUSTOM = 'custom'
const OPTIONS: ReadonlyArray<SegmentedOption> = [
  ...PAYMENT_TERM_PRESETS.map(preset => ({ value: String(preset.days), label: preset.label })),
  { value: CUSTOM, label: 'Personalizado' }
]

/**
 * Plazo de pago: atajos habituales (Contado = 0 días) y «Personalizado» para cualquier valor de 0 a 365.
 * Un valor guardado que no es atajo abre directamente el modo personalizado.
 */
export const PaymentTermField = ({ id, value, error, onChange, onBlur }: PaymentTermFieldProps) => {
  const [custom, setCustom] = useState(() => !isPresetTerm(value))
  const customMode = custom || !isPresetTerm(value)

  useEffect(() => { if (!isPresetTerm(value)) {setCustom(true)} }, [value])

  const choose = (option: string): void => {
    if (option === CUSTOM) {
      setCustom(true)
      requestAnimationFrame(() => (document.getElementById(id) as HTMLInputElement | null)?.select())
      return
    }
    setCustom(false)
    onChange(option)
  }

  return (
    <div className={styles.termField}>
      <span className={styles.label} id={`${id}-group-label`}>Plazo de pago</span>
      <SegmentedControl
        ariaDescribedBy={`${id}-hint`}
        ariaLabelledBy={`${id}-group-label`}
        id={customMode ? undefined : id}
        onChange={choose}
        options={OPTIONS}
        value={customMode ? CUSTOM : value.trim()}
        variant='chips'
      />
      <p className={styles.hint} id={`${id}-hint`}>Días que tienes para pagar sus facturas. Contado: vence el mismo día.</p>
      {customMode && (
        <div className={styles.customTerm}>
          <InputHooks
            errorMessage={error ?? ''}
            id={id}
            inputMode='numeric'
            name='paymentTermDays'
            onBlur={onBlur}
            onChange={event => onChange(event.target.value.replace(/\D/g, '').slice(0, 3))}
            title='Plazo en días'
            value={value}
          />
        </div>
      )}
      {error && !customMode && <p className={styles.error} role='alert'>{error}</p>}
    </div>
  )
}
