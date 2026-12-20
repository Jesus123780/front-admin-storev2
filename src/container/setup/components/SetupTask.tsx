'use client'

import { getGlobalStyle, Icon } from 'pkg-components'

import { actionLabel, type SetupStepView } from '../steps'
import styles from './SetupTask.module.css'
import { StepAction } from './StepAction'

const STATE_LABEL = { pending: 'Pendiente', progress: 'En progreso', done: 'Completado' } as const

const iconColor = (step: SetupStepView, featured: boolean): string => {
  if (step.state === 'done') {return getGlobalStyle('--color-feedback-success-dark')}
  return getGlobalStyle(featured ? '--color-primary-red' : '--color-icons-black')
}

/** Icon tile with a small check when done; sparkles when it was completed since the last visit. */
export const TaskIcon = ({ step, featured = false, celebrate = false }: {
  step: SetupStepView
  featured?: boolean
  celebrate?: boolean
}) => (
  <span aria-hidden='true' className={`${styles.tile} ${styles[`tile_${step.state}`]} ${featured ? styles.tile_featured : ''}`}>
    <Icon color={iconColor(step, featured)} icon={step.icon} size={featured ? 24 : 20} />
    {step.state === 'done' && (
      <span className={`${styles.check} ${celebrate ? styles.check_new : ''}`}>
        <Icon color='#fff' icon='IconMiniCheck' size={10} />
      </span>
    )}
    {celebrate && (
      <span className={styles.sparkles}>
        {Array.from({ length: 6 }, (_, index) => <span key={index} style={{ '--i': index } as React.CSSProperties} />)}
      </span>
    )}
  </span>
)

export const SetupTask = ({ step, celebrate, onOpen }: { step: SetupStepView, celebrate: boolean, onOpen?: () => void }) => {
  const label = actionLabel(step.state, step.isDefault)
  return (
    <li className={`${styles.task} ${styles[`task_${step.state}`]}`}>
      <TaskIcon celebrate={celebrate} step={step} />
      <div className={styles.body}>
        <h3 className={styles.title}>
          {step.title}
          <span className={styles.sr_only}>, {STATE_LABEL[step.state]}</span>
        </h3>
        <p className={styles.meta}>
          {step.state === 'done' && step.detail ? step.detail : step.description}
          {step.state === 'progress' && step.detail ? <span className={styles.partial}> · {step.detail}</span> : null}
        </p>
        {step.state === 'pending' && step.detail && <p className={styles.note}>{step.detail}</p>}
      </div>
      <StepAction
        ariaLabel={`${label}: ${step.title}`}
        className={step.state === 'done' && !step.isDefault ? styles.action_quiet : styles.action_outline}
        href={step.href}
        onOpen={onOpen}
      >
        {label}
      </StepAction>
    </li>
  )
}
