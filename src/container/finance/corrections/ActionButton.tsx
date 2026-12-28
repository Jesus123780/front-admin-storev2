import { Button } from 'pkg-components'
import React from 'react'

import refunds from '../refunds/Refunds.module.css'
import styles from './ActionButton.module.css'

/** Botón de una operación sensible: el indicador va dentro y, mientras corre cualquiera, los demás esperan. */
export const ActionButton = ({ children, intent, type = 'button', busy, loading, loadingText, disabled = false, onClick }: {
  children: React.ReactNode
  intent: 'primary' | 'secondary' | 'danger'
  type?: 'button' | 'submit'
  /** Hay una operación en curso, sea o no la de este botón. */
  busy: boolean
  loading: boolean
  loadingText: string
  disabled?: boolean
  onClick?: () => void
}) => <>
  <Button type={type} primary={intent === 'primary'} neutral={intent === 'secondary'} destructive={intent === 'danger'} size='medium' iconSize={20} borderRadius='8px' width='100%'
    className={`${styles.button} ${styles[intent]}`} loading={loading} aria-busy={loading} disabled={busy || disabled} onClick={onClick}>{children}</Button>
  <span className={refunds.srOnly} role='status'>{loading ? loadingText : ''}</span>
</>
