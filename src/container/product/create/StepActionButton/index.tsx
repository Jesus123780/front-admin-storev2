import React from 'react'

import styles from './styles.module.css'

export interface StepActionButtonProps {
  /** Texto normal del botón. */
  label: string
  /** Texto mientras la acción está en curso. */
  busyLabel?: string
  busy?: boolean
  disabled?: boolean
  /** Último paso: muestra un check en lugar de la flecha. */
  final?: boolean
  onClick: () => void
}

const ArrowIcon = () => (
  <svg viewBox='0 0 20 20' width='18' height='18' aria-hidden='true'>
    <path d='M4 10h11m-4-4 4 4-4 4' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
)

const CheckIcon = () => (
  <svg viewBox='0 0 20 20' width='18' height='18' aria-hidden='true'>
    <path d='m4.5 10.5 3.5 3.5 7.5-8' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
)

/**
 * Botón principal del flujo de pasos.
 * - Ocupado: spinner + texto de progreso; no admite doble clic.
 * - Deshabilitado: tono neutro (el motivo se muestra al lado).
 */
export const StepActionButton = ({
  label,
  busyLabel = 'Guardando…',
  busy = false,
  disabled = false,
  final = false,
  onClick
}: StepActionButtonProps) => (
  <button
    type='button'
    className={styles.button}
    data-busy={busy || undefined}
    disabled={disabled || busy}
    aria-busy={busy}
    onClick={onClick}
  >
    {busy
      ? <span className={styles.spinner} aria-hidden='true' />
      : null}
    <span className={styles.label} aria-live='polite'>
      {busy ? busyLabel : label}
    </span>
    {!busy && (
      <span className={styles.icon}>
        {final ? <CheckIcon /> : <ArrowIcon />}
      </span>
    )}
  </button>
)
