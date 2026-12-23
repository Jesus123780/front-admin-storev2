'use client'

import { Button } from 'pkg-components'

import { SetupQuestion } from './SetupQuestion'

/** Anchor used by /setup#voz. */
export const VOICE_PREFERENCE_ID = 'voz'

interface Props {
  /** null: sin responder (la voz queda activada por defecto). */
  value: boolean | null
  disabled?: boolean
  onChange: (value: boolean) => void
  /** Reproduce un ejemplo; se llama desde el clic para poder activar el audio. */
  onListen: () => void
}

const DESCRIPTION = {
  pending: 'La caja dice el total, el pago recibido, el cambio y si un pago quedó pendiente o fue rechazado. Funciona sin internet. Si no respondes, quedan activados.',
  yes: 'Activados: la caja anuncia los cobros por voz. Cada persona puede silenciarlos en su perfil.',
  no: 'Desactivados: la caja no anuncia los cobros. Puedes activarlos aquí o en Configuración → Ventas.'
} as const

/** «¿Quieres avisos por voz al cobrar?»: interruptor del comercio para la voz de la caja. */
export const VoicePreference = ({ value, disabled = false, onChange, onListen }: Props) => (
  <SetupQuestion
    description={value === null ? DESCRIPTION.pending : value ? DESCRIPTION.yes : DESCRIPTION.no}
    disabled={disabled}
    extra={(
      <Button type='button' onClick={onListen}>
        Escuchar ejemplo
      </Button>
    )}
    id={VOICE_PREFERENCE_ID}
    title='¿Quieres avisos por voz al cobrar?'
    value={value}
    onChange={onChange}
  />
)
