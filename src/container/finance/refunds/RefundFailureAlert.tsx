'use client'

import Link from 'next/link'
import { AlertInfo } from 'pkg-components'

import type { RefundAlert, RefundAlertAction } from './refundMessages'
import styles from './Refunds.module.css'

const LABELS: Record<Exclude<RefundAlertAction, 'GO_TO_CASH'>, string> = {
  CHANGE_CASH: 'Cambiar caja',
  RELOAD_CASH: 'Consultar cajas disponibles',
  VERIFY: 'Verificar estado',
  RETRY_SAME_KEY: 'Reintentar con la misma solicitud',
  DISCARD: 'Descartar intento'
}

export interface RefundFailureAlertProps {
  alert: RefundAlert
  role: 'alert' | 'status'
  busy: boolean
  onAction: (action: Exclude<RefundAlertAction, 'GO_TO_CASH'>) => void
}

/** Fallo persistente (no un toast): se queda hasta que el flujo lo resuelve. */
export function RefundFailureAlert ({ alert, role, busy, onAction }: RefundFailureAlertProps) {
  return <div className={styles.stack}>
    <AlertInfo type={alert.type} role={role} title={alert.title} message={alert.description} />
    {alert.actions.length > 0 && <div className={styles.actions}>
      {alert.actions.map(action => action === 'GO_TO_CASH'
        ? <Link key={action} className={styles.linkButton} href='/finance/cash'>Ir a gestión de caja</Link>
        : <button key={action} type='button' className={styles.secondary} disabled={busy} onClick={() => { onAction(action) }}>{LABELS[action]}</button>)}
    </div>}
  </div>
}
