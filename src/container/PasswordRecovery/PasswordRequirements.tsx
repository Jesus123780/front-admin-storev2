'use client'

import { getGlobalStyle, Icon } from 'pkg-components'

import styles from './PasswordFields.module.css'
import { type PasswordCheck } from './passwordPolicy'

interface Props {
  checks: PasswordCheck[]
  id?: string
  title?: string
}

/** Lista de requisitos de contraseña con estado en vivo. */
export const PasswordRequirements = ({ checks, id, title }: Props) => (
  <div className={styles.requirements}>
    {title && <span className={styles.requirements_title}>{title}</span>}
    <ul aria-live='polite' className={styles.rules} id={id}>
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
