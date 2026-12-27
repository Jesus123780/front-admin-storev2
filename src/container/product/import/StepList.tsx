'use client'

import { Icon } from 'pkg-components'
import {
 type ComponentProps, type ReactNode, useEffect, useRef 
} from 'react'

import { WIZARD_STEPS, type WizardStep } from './steps'
import styles from './styles.module.css'

type IconName = ComponentProps<typeof Icon>['icon']

interface StepListProps {
  active: number
  disabled: boolean
  /** Un paso no alcanzable se puede pulsar: el asistente explica qué falta. */
  reachable: (index: number) => boolean
  /** Resumen corto del estado de cada paso; se muestra en los ya completados. */
  summaries: readonly ReactNode[]
  onSelect: (index: number) => void
  /** Pasos a mostrar; por defecto, los de productos. */
  steps?: ReadonlyArray<Omit<WizardStep, 'id'> & { id: string }>
}

/** Pasos numerados en lista: vertical en pantallas anchas, fila compacta en estrechas. */
export const StepList = ({ active, disabled, reachable, summaries, onSelect, steps = WIZARD_STEPS }: StepListProps) => {
  const listRef = useRef<HTMLOListElement>(null)
  // En estrecho la lista se desplaza en horizontal: se lleva al paso activo sin mover la página.
  useEffect(() => {
    const list = listRef.current
    const current = list?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!list || !current || list.scrollWidth <= list.clientWidth) {return}
    list.scrollLeft += current.getBoundingClientRect().left - list.getBoundingClientRect().left - (list.clientWidth - current.offsetWidth) / 2
  }, [active])
  return (
    <nav aria-label='Pasos de la importación'>
      <ol className={styles.steps} ref={listRef}>
        {steps.map((step, index) => {
          const done = index < active
          const summary = summaries[index]
          return (
            <li key={step.id}>
              <button
                aria-current={index === active ? 'step' : undefined}
                className={`${styles.step} ${!reachable(index) && index !== active ? styles.stepLocked : ''}`}
                disabled={disabled}
                type='button'
                onClick={() => onSelect(index)}
              >
                <span aria-hidden='true' className={styles.stepIcon}>
                  <span className={styles.stepNumber}>{step.number}</span>
                  <Icon color='currentColor' icon={(done ? 'IconMiniCheck' : step.icon) as IconName} size={18} />
                </span>
                <span className={styles.stepTitle}>
                  <span className={styles.visuallyHidden}>{step.number}. </span>{step.title}
                  {done && <span className={styles.visuallyHidden}> (completado)</span>}
                </span>
                <span className={styles.stepText}>{step.description}</span>
                {summary && <span className={styles.stepSummary}>{summary}</span>}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
