'use client'

import {
 getGlobalStyle, Icon, InputHooks 
} from 'pkg-components'
import { useId, useState } from 'react'

import styles from './PasswordFields.module.css'
import {
  MAX_LENGTH,
  passwordChecks,
  passwordStrength,
  STRENGTH_LABEL
} from './passwordPolicy'

interface Props {
  password: string
  confirm: string
  disabled?: boolean
  onPasswordChange: (value: string) => void
  onConfirmChange: (value: string) => void
}

/**
 * New password + confirmation with show/hide, strength meter and live rules.
 * Values stay in component memory only (never persisted).
 */
export const PasswordFields = ({
  password,
  confirm,
  disabled = false,
  onPasswordChange,
  onConfirmChange
}: Props) => {
  const [visible, setVisible] = useState(false)
  const strength = passwordStrength(password)
  const checks = passwordChecks(password, confirm)
  const rulesId = useId()

  return (
    <div aria-describedby={rulesId} className={styles.fields} role='group'>
      <div className={styles.input_row}>
        <InputHooks
          autoComplete='new-password'
          disabled={disabled}
          marginBottom='none'
          name='password'
          title='Nueva contraseña'
          type={visible ? 'text' : 'password'}
          value={password}
          onChange={event => onPasswordChange(event.target.value.slice(0, MAX_LENGTH))}
        />
        <button
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          className={styles.toggle}
          disabled={disabled}
          type='button'
          onClick={() => setVisible(value => !value)}
        >
          <Icon
            color={getGlobalStyle(visible ? '--color-icons-primary' : '--color-icons-gray')}
            icon='IconShowEye'
            size={20}
          />
        </button>
      </div>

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
        type={visible ? 'text' : 'password'}
        value={confirm}
        onChange={event => onConfirmChange(event.target.value.slice(0, MAX_LENGTH))}
      />

      <ul aria-live='polite' className={styles.rules} id={rulesId}>
        {checks.map(check => (
          <li className={check.ok ? styles.rule_ok : styles.rule} key={check.id}>
            <Icon
              color={getGlobalStyle(check.ok ? '--color-icons-success' : '--color-icons-gray')}
              icon={check.ok ? 'IconMiniCheck' : 'IconClose'}
              size={14}
            />
            {check.label}
          </li>
        ))}
      </ul>
    </div>
  )
}
