import type { CashMovement } from 'npm-pkg-hook'
import { Button, formatCashMinor, InputHooks } from 'pkg-components'
import { useState } from 'react'

import { CashReturnField } from '../../purchases/components/CashReturnField'
import { useCashReturn } from '../../purchases/components/useCashReturn'
import styles from './cash-management.layout.module.css'

type ReversibleMovement = Pick<CashMovement, 'id' | 'sessionId' | 'sequence' | 'direction' | 'amountMinor'>

interface ReverseMovementPanelProps {
  movement: ReversibleMovement
  movementLabel: string
  busy: boolean
  onCancel: () => void
  onConfirm: (input: { sessionId: string, movementId: string, reason: string, returnSessionId?: string }) => void
}

/** Confirma el reverso de un movimiento: motivo, qué caja lo recibe y aviso de que es definitivo. */
export const ReverseMovementPanel = ({ movement, movementLabel, busy, onCancel, onConfirm }: ReverseMovementPanelProps) => {
  const [reason, setReason] = useState('')
  const cash = useCashReturn(movement.sessionId)
  const confirm = () => onConfirm({
    sessionId: movement.sessionId, movementId: movement.id, reason: reason.trim(),
    ...(cash.returnSessionId ? { returnSessionId: cash.returnSessionId } : {})
  })
  return (
    <div aria-label={`Revertir el movimiento ${movement.sequence}`} role='group'>
      <h3 className={styles.subheading}>¿Revertir {movementLabel} de {formatCashMinor(movement.amountMinor)}?</h3>
      <p className={styles.mutedText}>Es definitivo y se hace una sola vez. El movimiento original queda en el historial.</p>
      <CashReturnField cash={cash} className={styles.mutedText} direction={movement.direction === 'IN' ? 'OUT' : 'IN'} disabled={busy} />
      <InputHooks disabled={busy} maxLength={300} name='cash-reversal-reason' onChange={event => setReason(event.target.value)} placeholder='Motivo de la corrección' title='Motivo de la corrección' value={reason} />
      <div className={styles.actions}>
        <Button className={styles.secondary} disabled={busy} onClick={onCancel} primary={false} type='button'>Volver</Button>
        <Button disabled={busy || reason.trim().length < 3 || !cash.ready} onClick={confirm} type='button'>Sí, revertir</Button>
      </div>
    </div>
  )
}
