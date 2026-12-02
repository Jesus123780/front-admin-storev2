'use client'

import { InputHooks } from 'pkg-components'
import { useId } from 'react'

import styles from './PasswordFields.module.css'
import {
  MAX_LENGTH,
  passwordChecks,
  passwordStrength,
  STRENGTH_LABEL
} from './passwordPolicy'
import { PasswordRequirements } from './PasswordRequirements'

interface Props {
  password: string
  confirm: string
  disabled?: boolean
  onPasswordChange: (value: string) => void
  onConfirmChange: (value: string) => void
}

/**
 * New password + confirmation, strength meter and live rules.
 * Values stay in component memory only (never persisted).
 */
export const PasswordFields = ({
  password,
  confirm,
  disabled = false,
  onPasswordChange,
  onConfirmChange
}: Props) => {
  const strength = passwordStrength(password)
  const checks = passwordChecks(password, confirm)
  const rulesId = useId()

  return (
    <div aria-describedby={rulesId} className={styles.fields} role='group'>
      <InputHooks
        autoComplete='new-password'
        disabled={disabled}
        marginBottom='none'
        name='password'
        title='Nueva contraseña'
        type='password'
        value={password}
        onChange={event => onPasswordChange(event.target.value.slice(0, MAX_LENGTH))}
      />

      <div
        aria-label={`Seguridad: ${STRENGTH_LABEL[strength] || 'sin evaluar'}`}
        className={styles.meter}
        data-strength={strength}
        role='img'
      >
        {[1, 2, 3, 4].map(level => (
          <span className={level <= strength ? styles.meter_on : styles.meter_off} key={level} />
        ))}
      </div>
      {password && <span className={styles.meter_label} data-strength={strength}>{STRENGTH_LABEL[strength]}</span>}

      <InputHooks
        autoComplete='new-password'
        disabled={disabled}
        marginBottom='none'
        name='confirm'
        title='Confirmar contraseña'
        type='password'
        value={confirm}
        onChange={event => onConfirmChange(event.target.value.slice(0, MAX_LENGTH))}
      />

      <PasswordRequirements checks={checks} id={rulesId} />
    </div>
  )
}
