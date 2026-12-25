import {
 Button, Icon, ProcessStepper 
} from 'pkg-components'

import type { CashGuideState, CloseStep } from './cash-guide'
import styles from './cash-management.layout.module.css'

export interface GuideCardAction { id: string, label: string, primary?: boolean, disabled?: boolean, onClick: () => void }

interface GuideCardProps {
  guide: Pick<CashGuideState, 'icon' | 'tone' | 'title' | 'description' | 'stage'>
  actions: readonly GuideCardAction[]
  /** Pasos del cierre en curso; vacío si la etapa no es parte de una secuencia. */
  steps?: readonly CloseStep[]
}

/** Qué ocurre ahora en la caja y cuál es el siguiente paso. */
export const GuideCard = ({ guide, actions, steps = [] }: GuideCardProps) => (
  <section aria-label='Siguiente paso' className={styles.card} data-stage={guide.stage}>
    {steps.length > 0 && <ProcessStepper ariaLabel='Pasos del cierre' steps={steps} />}
    <div className={styles.guide} data-tone={guide.tone}>
      <span aria-hidden='true' className={styles.registerIcon}><Icon color='currentColor' icon={guide.icon} size={20} /></span>
      <div className={styles.guideText} role='status'><h2>{guide.title}</h2><p>{guide.description}</p></div>
      {actions.length > 0 && (
        <div className={styles.guideActions}>
          {actions.map(action => (
            <Button key={action.id} type='button' title={action.label} primary={action.primary} className={action.primary ? styles.primary : styles.secondary} disabled={action.disabled} onClick={action.onClick}>{action.label}</Button>
          ))}
        </div>
      )}
    </div>
  </section>
)
