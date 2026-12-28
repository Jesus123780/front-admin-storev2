import { Icon } from 'pkg-components'
import type { ReactNode } from 'react'

import styles from './ProfilePanel.module.css'

interface ProfilePanelProps {
  /** Id of the heading, which names the section. */
  titleId: string
  title: string
  caption?: ReactNode
  icon: string
  /** Control that applies to the whole panel (period, view…). */
  aside?: ReactNode
  className?: string
  children: ReactNode
}

/** Surface of the employee profile: one frame per topic, with the same header in all of them. */
export function ProfilePanel({ titleId, title, caption, icon, aside, className, children }: ProfilePanelProps) {
  return (
    <section aria-labelledby={titleId} className={[styles.panel, className].filter(Boolean).join(' ')}>
      <header className={styles.header}>
        <span aria-hidden='true' className={styles.icon}><Icon color='currentColor' icon={icon} size={18} /></span>
        <div className={styles.heading}>
          <h2 id={titleId}>{title}</h2>
          {caption && <p>{caption}</p>}
        </div>
        {aside && <div className={styles.aside}>{aside}</div>}
      </header>
      {children}
    </section>
  )
}
