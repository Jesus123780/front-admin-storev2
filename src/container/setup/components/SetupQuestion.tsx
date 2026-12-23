'use client'

import { Button } from 'pkg-components'
import type { ReactNode } from 'react'

import styles from './SetupQuestion.module.css'

interface Props {
  /** Ancla de la pregunta (p. ej. /setup#recetas). */
  id: string
  title: string
  /** Explicación según la respuesta actual. */
  description: string
  /** null: aún sin responder. */
  value: boolean | null
  disabled?: boolean
  onChange: (value: boolean) => void
  /** Llama la atención (borde que rebota) cuando se llega aquí a propósito. */
  highlight?: boolean
  /** Acción secundaria bajo la explicación (p. ej. escuchar un ejemplo). */
  extra?: ReactNode
}

/** Pregunta única de /setup: una tarjeta con dos respuestas excluyentes. */
export const SetupQuestion = ({ id, title, description, value, disabled = false, onChange, highlight = false, extra }: Props) => (
  <section aria-labelledby={`${id}-title`} className={highlight ? `${styles.card} ${styles.highlight}` : styles.card} id={id}>
    <div className={styles.body}>
      <h3 className={styles.title} id={`${id}-title`}>{title}</h3>
      <p className={styles.meta}>{description}</p>
      {extra ? <div className={styles.extra}>{extra}</div> : null}
    </div>
    <div aria-label={title} className={styles.choices} role='group'>
      <Button aria-pressed={value === true} disabled={disabled} primary={value === true} type='button' onClick={() => { onChange(true) }}>
        Sí
      </Button>
      <Button aria-pressed={value === false} disabled={disabled} primary={value === false} type='button' onClick={() => { onChange(false) }}>
        No
      </Button>
    </div>
  </section>
)
