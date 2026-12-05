'use client'

import { Button, OperationStatus } from 'pkg-components'
import {
 useEffect, useRef, useState 
} from 'react'

import { describeRecovery, type RecoveryPhase } from '../checkout-outcome'
import styles from './styles.module.css'

type Pending = 'verify' | 'discard' | null

interface RecoveryPanelProps {
  phase: RecoveryPhase
  busy: boolean
  /** Busca evidencia del cobro original; si existe, recupera el comprobante y limpia el carrito. */
  onVerify: () => void
  /** Reenvía el MISMO registro (misma referencia): nunca crea un cobro nuevo. */
  onRetry: () => void
  /** Descarta el intento; solo se ofrece cuando el servidor confirmó que no hubo cobro. */
  onDiscard: () => void
}

const CONFIRM_COPY: Record<Exclude<Pending, null>, { body: string, confirm: string }> = {
  verify: {
    body: 'Si se encuentra el cobro original, se recupera su comprobante y se limpia el carrito actual.',
    confirm: 'Sí, verificar'
  },
  discard: {
    body: 'El intento se descarta y podrás registrar la venta de nuevo. No se devuelve ni se cobra dinero.',
    confirm: 'Sí, descartar intento'
  }
}

/**
 * Recuperación de un cobro incierto dentro del checkout. Las acciones con consecuencias piden una
 * confirmación en línea (sin `window.confirm`: no bloquea Electron y es accesible); el reintento
 * reutiliza la misma referencia y no la requiere.
 */
export const RecoveryPanel = ({ phase, busy, onVerify, onRetry, onDiscard }: RecoveryPanelProps) => {
  const [pending, setPending] = useState<Pending>(null)
  const confirmRef = useRef<HTMLDivElement>(null)
  const copy = describeRecovery(phase)

  // Un cambio de fase (p. ej. el servidor confirmó que no hubo cobro) cancela la confirmación abierta.
  useEffect(() => { setPending(null) }, [phase.kind])
  // Foco en la confirmación al abrirla (WCAG 2.4.3).
  useEffect(() => {
    if (pending !== null) {confirmRef.current?.querySelector<HTMLButtonElement>('button')?.focus()}
  }, [pending])

  if (copy === null) {return null}
  const reference = phase.kind === 'unknown' || phase.kind === 'no-charge' ? phase.reference : undefined

  const run = (action: Exclude<Pending, null>) => {
    setPending(null)
    if (action === 'verify') {onVerify()}
    else {onDiscard()}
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
    : phase.kind === 'unknown' || phase.kind === 'no-charge'
      ? (
        <>
          {phase.kind === 'no-charge' && <Button primary disabled={busy} onClick={() => setPending('discard')}>Descartar intento</Button>}
          <Button primary={phase.kind === 'unknown'} disabled={busy} onClick={() => setPending('verify')}>Verificar cobro anterior</Button>
          {phase.canRetry && <Button disabled={busy} onClick={onRetry}>Reintentar el mismo registro</Button>}
        </>
        )
      : null

  return (
    <OperationStatus
      tone={copy.tone}
      title={copy.title}
      reference={reference}
      description={<p>{copy.description}</p>}
      facts={copy.facts}
      actions={actions}
    />
  )
}
