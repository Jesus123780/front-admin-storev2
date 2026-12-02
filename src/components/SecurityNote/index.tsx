'use client'

import {
  getGlobalStyle, Icon, StatusTag
} from 'pkg-components'

import styles from './styles.module.css'

export const DEFAULT_SECURITY_ITEMS = [
  'Contraseña protegida',
  'Sesión verificada'
]

interface Props {
  /** Garantías a mostrar; deben ser ciertas para el flujo donde se usa. */
  items?: string[]
  description?: string
}

/**
 * Sello de seguridad de las pantallas de ingreso.
 * Solo afirma lo que el backend garantiza: contraseñas con hash bcrypt
 * (nunca en texto plano) y sesión emitida tras verificar identidad.
 */
export const SecurityNote = ({
  items = DEFAULT_SECURITY_ITEMS,
  description = 'Tu contraseña se guarda protegida y nunca en texto plano.'
}: Props) => (
  <aside aria-label='Seguridad del acceso' className={styles.note}>
    <span aria-hidden='true' className={styles.shield}>
      <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconShield' size={22} />
    </span>
    <div className={styles.body}>
      <strong className={styles.title}>Acceso protegido</strong>
      <p className={styles.description}>{description}</p>
      <ul className={styles.tags}>
        {items.map(item => (
          <li key={item}><StatusTag label={item} size='sm' tone='success' /></li>
        ))}
      </ul>
    </div>
  </aside>
)
