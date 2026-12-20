'use client'

import { ProgressBar } from 'pkg-components'
import { useEffect, useState } from 'react'

import styles from './SetupProgress.module.css'

interface SetupProgressProps {
  done: number
  total: number
  percent: number
  /** Percentage shown on the previous visit: the bar grows from there. */
  fromPercent: number | null
  message: string
}

export const SetupProgress = ({
  done, total, percent, fromPercent, message
}: SetupProgressProps) => {
  const [shown, setShown] = useState(fromPercent ?? 0)

  useEffect(() => {
    // Next frame, so the width transition runs from the previous value.
    const frame = window.requestAnimationFrame(() => { setShown(percent) })
    return () => { window.cancelAnimationFrame(frame) }
  }, [percent])

  const complete = total > 0 && done === total

  return (
    <div className={`${styles.progress} ${complete ? styles.complete : ''}`}>
      <div className={styles.figures}>
        <span className={styles.percent}>{percent}%</span>
        <span className={styles.count}>{done} de {total} tareas</span>
      </div>
      <div className={styles.track}>
        <ProgressBar label={`Configuración: ${done} de ${total} tareas completadas`} progress={shown} />
      </div>
      <p aria-live='polite' className={styles.message}>{message}</p>
    </div>
  )
}
