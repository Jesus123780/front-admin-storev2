'use client'

import Link from 'next/link'
import { Icon } from 'pkg-components'
import type { ReactNode } from 'react'

import styles from './NextStepCallout.module.css'

interface NextStepCalloutProps {
  tone?: 'info' | 'warning'
  title: ReactNode
  children?: ReactNode
  /** Acción que resuelve la situación: navega (`href`) o actúa en la pantalla (`onClick`). */
  action?: { label: string, href?: string, onClick?: () => void }
}

/**
 * Aviso de «qué hacer ahora» con datos reales de la pantalla (por ejemplo, mercancía por facturar).
 * Solo se muestra cuando hay algo pendiente; quien lo usa decide la condición.
 * @param props
 * @returns Aviso con su acción.
 */
export const NextStepCallout = ({ tone = 'info', title, children, action }: NextStepCalloutProps) => (
  <div className={styles.callout} data-tone={tone} role='status'>
    <Icon icon={tone === 'warning' ? 'IconWarning' : 'IconInfo'} size={16} />
    <div className={styles.calloutText}>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </div>
    {action && (action.href
      ? <Link className={styles.calloutAction} href={action.href}>{action.label} →</Link>
      : <button className={styles.calloutAction} onClick={action.onClick} type='button'>{action.label} →</button>)}
  </div>
)
