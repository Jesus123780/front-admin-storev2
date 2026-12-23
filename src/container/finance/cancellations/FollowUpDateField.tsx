'use client'

import { InputDate } from 'pkg-components'

import styles from '../refunds/Refunds.module.css'
import { dateInputToIso } from './cancellationFlow'
import local from './CancellationsPage.module.css'

export interface FollowUpDateFieldProps {
  id: string
  label: string
  /** Fecha local `YYYY-MM-DD`; vacía mientras no se elige. */
  value: string
  disabled: boolean
  onChange: (value: string) => void
}

/** Fecha pasada u hoy de un paso del seguimiento, con el calendario de pkg-components. */
export function FollowUpDateField ({ id, label, value, disabled, onChange }: FollowUpDateFieldProps) {
  const date = value === '' ? null : new Date(`${value}T12:00:00`)
  return <div className={local.dateField}>
    <InputDate id={id} label={label} floating date={date} value={date} disabled={disabled} maxDate={new Date()}
      placeholder='Selecciona la fecha' style={{ width: '100%', height: 56 }}
      onChange={next => { onChange(next.toLocaleDateString('sv-SE')) }} />
    {value !== '' && dateInputToIso(value) === null && <p className={styles.fieldError} role='alert'>La fecha no puede ser futura.</p>}
  </div>
}
