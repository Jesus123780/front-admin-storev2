import { Icon } from 'pkg-components'
import React from 'react'

import styles from './ProgressSteps.module.css'

interface ProgressStepsProps {
  titles: string[]
  current: number
  /** Solo se puede volver a pasos ya completados. */
  onBack?: (index: number) => void
}

/** Indicador de progreso compacto; en móvil oculta las etiquetas. */
export const ProgressSteps = ({ titles, current, onBack }: ProgressStepsProps) => (
  <ol className={styles.steps} aria-label='Progreso del registro'>
    {titles.map((title, i) => {
      const done = i < current
      const active = i === current
      return (
        <li
          key={title}
          className={`${styles.step} ${done ? styles.done : ''} ${active ? styles.active : ''}`}
          aria-current={active ? 'step' : undefined}
        >
          <button
            type='button'
            className={styles.dot}
            disabled={!done}
            onClick={() => onBack?.(i)}
            aria-label={done ? `Volver a ${title}` : title}
          >
            {done ? <Icon icon='IconMiniCheck' size={12} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} /> : i + 1}
          </button>
          <span className={styles.label}>{title}</span>
        </li>
      )
    })}
  </ol>
)
