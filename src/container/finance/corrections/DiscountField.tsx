'use client'

import {
 AmountInput, getCurrencySymbol, Icon, InputHooks, PREDEFINED_PERCENTS, PredefinedPercentButton, SegmentedControl 
} from 'pkg-components'
import React, {
 useEffect, useRef, useState 
} from 'react'

import refunds from '../refunds/Refunds.module.css'
import styles from './ContentEditor.module.css'
import type { EditState } from './correctionDraft'

type Discount = Pick<EditState, 'discountType' | 'discountValue'>
const TYPES: ReadonlyArray<{ value: EditState['discountType'], label: string }> = [{ value: 'PERCENT', label: 'Porcentaje' }, { value: 'AMOUNT', label: 'Valor fijo' }]
const MAX_DIGITS = 9
const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '').slice(0, MAX_DIGITS)

/** Descuento de la venta con los mismos porcentajes rápidos del cobro. Se aplica al escribir: no hay un segundo paso que se pueda olvidar. */
export const DiscountField = ({ discountType, discountValue, disabled, onChange }: Discount & { disabled: boolean, onChange: (next: Discount) => void }) => {
  // AmountInput conserva su texto cuando el valor se vacía desde fuera: se vuelve a montar, como en el cobro.
  const [cleared, setCleared] = useState(0)
  const fields = useRef<HTMLDivElement>(null)
  // «Quitar» desaparece al pulsarlo: el foco pasa al campo.
  useEffect(() => { if (cleared > 0) {fields.current?.querySelector('input')?.focus()} }, [cleared])
  const percent = discountType === 'PERCENT'
  const setValue = (value: string) => { onChange({ discountType, discountValue: value }) }

  return <section className={styles.discount} aria-labelledby='correction-discount-title'>
    <div className={styles.groupHeader}>
      <h3 id='correction-discount-title' className={styles.groupTitle}><Icon icon='IconPromo' size={18} color='currentColor' style={{ cursor: 'inherit' }} />Descuento de la venta</h3>
      {Number(discountValue) > 0 && <button type='button' className={refunds.textButton} disabled={disabled} onClick={() => { setValue(''); setCleared(count => count + 1) }}>Quitar<span className={refunds.srOnly}> descuento</span></button>}
    </div>
    <div ref={fields} className={styles.discountFields}>
      <SegmentedControl ariaLabel='Tipo de descuento' options={TYPES} value={discountType} disabled={disabled} onChange={type => { if (type !== discountType) {onChange({ discountType: type, discountValue: '' })} }} />
      {percent
        ? <InputHooks density='compact' disabled={disabled} errorMessage={Number(discountValue) > 100 ? 'Máximo 100 %' : ''} inputMode='numeric' name='correction-discount' placeholder='0' title='Descuento' value={discountValue}
            onChange={event => { setValue(digits(event.target.value)) }} />
        : <AmountInput key={cleared} density='compact' disableAbbreviations allowDecimals={false} allowNegativeValue={false} decimalsLimit={0} disabled={disabled} label='Descuento' maxLength={MAX_DIGITS} name='correction-discount' placeholder='0' prefix={getCurrencySymbol()} value={discountValue}
            onValueChange={value => { setValue(digits(value)) }} />}
      {percent && <div className={styles.percents} role='group' aria-label='Porcentajes frecuentes'>
        {PREDEFINED_PERCENTS.map(value => <PredefinedPercentButton key={value} percent={value} active={Number(discountValue) === value} disabled={disabled} onSelect={next => { setValue(String(next)) }} />)}
      </div>}
    </div>
  </section>
}
