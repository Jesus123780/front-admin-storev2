'use client'

import { Checkbox, InputHooks } from 'pkg-components'

import { money } from '../format'
import styles from './pay.module.css'

interface AdvanceAcknowledgementProps {
  advanceMinor: bigint
  accepted: boolean
  reason: string
  disabled: boolean
  onAccept: (accepted: boolean) => void
  onReason: (reason: string) => void
}

/** Un anticipo solo nace si alguien lo reconoce por su valor y dice por qué: queda en el pago con su usuario y fecha. */
export const AdvanceAcknowledgement = ({ advanceMinor, accepted, reason, disabled, onAccept, onReason }: AdvanceAcknowledgementProps) => (
  <section aria-label='Confirmar anticipo' className={styles.acknowledgement}>
    <Checkbox
      checked={accepted}
      disabled={disabled}
      id='advance-acknowledgement'
      label={`Confirmo que ${money(advanceMinor)} no pagan ninguna factura y quedan como anticipo con el proveedor.`}
      name='advance-acknowledgement'
      onChange={event => onAccept(event.target.checked)}
    />
    <InputHooks density='compact' disabled={disabled} maxLength={300} name='advance-reason' onChange={event => onReason(event.target.value)} required title='Motivo del anticipo' value={reason} />
  </section>
)
