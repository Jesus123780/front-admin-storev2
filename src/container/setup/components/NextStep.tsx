'use client'

import { Icon } from 'pkg-components'

import { actionLabel, type SetupStepView } from '../steps'
import { TaskIcon } from './SetupTask'
import styles from './SetupTask.module.css'
import { StepAction } from './StepAction'

/** The one thing to do now, expanded in place: the only primary action of the page (Hick, Fitts). */
export const NextStep = ({ step, onOpen }: { step: SetupStepView, onOpen?: () => void }) => {
  const label = actionLabel(step.state, step.isDefault)
  return (
    <li aria-current='step' className={styles.next}>
      <TaskIcon featured step={step} />
      <div className={styles.body}>
        <p className={styles.eyebrow}>{step.required ? 'Siguiente paso' : 'Recomendado'}</p>
        <h3 className={styles.next_title}>{step.title}</h3>
        <p className={styles.meta}>
          {step.description}
          {step.state === 'progress' && step.detail ? <span className={styles.partial}> · {step.detail}</span> : null}
        </p>
        {step.state === 'pending' && step.detail && <p className={styles.note}>{step.detail}</p>}
      </div>
      <StepAction ariaLabel={`${label}: ${step.title}`} className={styles.action_primary} href={step.href} onOpen={onOpen}>
        {label}
        <Icon color='currentColor' icon='IconArrowRight' size={16} />
      </StepAction>
    </li>
  )
}
