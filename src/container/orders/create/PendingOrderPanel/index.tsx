'use client'

import { Button, OperationStatus } from 'pkg-components'
import {
 useEffect, useRef, useState 
} from 'react'

import styles from '../RecoveryPanel/styles.module.css'

type Action = 'discard' | 'convert' | 'reload'

export interface PendingOrderPanelProps {
  /** CHARGED: la orden ya se cobró con otra venta. CHANGED: otro equipo la modificó. */
  issue: { kind: 'CHARGED' | 'CHANGED', message: string, saleReference: string | null }
  busy: boolean
  onDiscard: () => void
  onConvert: () => void
  onReload: () => void
}

const CONFIRM_COPY: Record<Action, { body: string, confirm: string }> = {
  discard: { body: 'Se quitan todos los productos del carrito. La venta ya registrada no cambia.', confirm: 'Sí, vaciar carrito' },
  convert: {
    body: 'Se cobrará otra vez como una venta distinta y se descontarán de nuevo los productos. Hazlo solo si el cliente está comprando algo más.',
    confirm: 'Sí, es una venta nueva'
  },
  reload: { body: 'El carrito se reemplaza por la orden guardada en el otro equipo. Lo que cambiaste aquí se pierde.', confirm: 'Sí, actualizar' }
}

/** Orden en espera que ya no se puede cobrar tal cual: toda salida es una decisión explícita, nunca un reintento. */
export const PendingOrderPanel = ({ issue, busy, onDiscard, onConvert, onReload }: PendingOrderPanelProps) => {
  const [pending, setPending] = useState<Action | null>(null)
  const confirmRef = useRef<HTMLDivElement>(null)
  useEffect(() => { setPending(null) }, [issue.kind])
  // Foco en la confirmación al abrirla (WCAG 2.4.3).
  useEffect(() => {
    if (pending !== null) {confirmRef.current?.querySelector<HTMLButtonElement>('button')?.focus()}
  }, [pending])

  const run = (action: Action) => {
    setPending(null)
    ;({ discard: onDiscard, convert: onConvert, reload: onReload })[action]()
  }

  const actions = pending !== null
    ? (
      <div ref={confirmRef} className={styles.confirm} role='group' aria-label='Confirmar acción'>
        <p className={styles.confirmText}>{CONFIRM_COPY[pending].body}</p>
        <div className={styles.confirmActions}>
          <Button primary disabled={busy} onClick={() => run(pending)}>{CONFIRM_COPY[pending].confirm}</Button>
          <Button disabled={busy} onClick={() => setPending(null)}>Cancelar</Button>
        </div>
      </div>
      )
    : issue.kind === 'CHARGED'
      ? (
        <>
          <Button primary disabled={busy} onClick={() => setPending('discard')}>Vaciar carrito</Button>
          <Button disabled={busy} onClick={() => setPending('convert')}>Convertir en venta nueva</Button>
        </>
        )
      : (
        <>
          <Button primary disabled={busy} onClick={() => setPending('reload')}>Actualizar la orden</Button>
          <Button disabled={busy} onClick={() => setPending('discard')}>Vaciar carrito</Button>
        </>
        )

  return (
    <OperationStatus
      tone='warning'
      title={issue.kind === 'CHARGED' ? 'Esta orden ya se cobró' : 'La orden cambió en otro equipo'}
      reference={issue.saleReference ?? undefined}
      description={<p>{issue.message}</p>}
      actions={actions}
    />
  )
}
