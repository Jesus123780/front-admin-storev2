import { AwesomeModal, InputHooks } from 'pkg-components'
import { useRef, useState } from 'react'

import styles from './cash-management.layout.module.css'
import { focusField } from './form-errors'

/** Mismo límite del servidor. */
const REASON_MAX = 500

interface OwnerCloseDialogProps {
  registerName: string
  /** El turno sigue abierto: tomarlo detiene los cobros. */
  selling: boolean
  busy: boolean
  onConfirm: (reason: string) => Promise<boolean>
  onClose: () => void
}

/** El propietario toma el cierre del turno de otra persona. El motivo es obligatorio y queda en el turno. */
export const OwnerCloseDialog = ({ registerName, selling, busy, onConfirm, onClose }: OwnerCloseDialogProps) => {
  const [reason, setReason] = useState('')
  const [attempted, setAttempted] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const missing = reason.trim() === ''
  const confirm = () => {
    if (missing) {setAttempted(true); focusField(root.current, 'ownerCloseReason'); return}
    // Si no se guardó (p. ej. entró una venta y cambió el turno), el motivo escrito sigue ahí para reintentar.
    void onConfirm(reason.trim()).then(saved => { if (saved) {onClose()} })
  }
  return (
    <AwesomeModal
      show size={styles.confirm} customHeight='auto' borderRadius='14px' padding={20}
      title='Cerrar el turno de otra persona' confirm={busy ? 'Guardando…' : 'Continuar al conteo'} cancel='Volver'
      disabled={busy} preventClose={busy} hideOnConfirm={false} onConfirm={confirm} onHide={onClose}
    >
      <div ref={root}>
        <ul className={styles.consequences}>
          {selling && <li>«{registerName}» deja de recibir cobros de inmediato y el turno no se puede reanudar.</li>}
          <li>Después cuentas el efectivo y cierras el turno. Si falta o sobra dinero, quedará registrado.</li>
          <li>En el turno queda escrito quién lo abrió, que lo cerraste tú y por qué.</li>
        </ul>
        <InputHooks
          density='compact' title='¿Por qué lo cierras tú?' name='ownerCloseReason' as='textarea' type='textarea' rows={2} maxLength={REASON_MAX}
          errorMessage={attempted && missing ? 'Escribe el motivo.' : ''} disabled={busy} value={reason} onChange={event => setReason(event.target.value)}
        />
      </div>
    </AwesomeModal>
  )
}
