import { Icon } from 'pkg-components/stories/atoms/Icon'
import type { CSSProperties } from 'react'

import styles from './styles.module.css'

interface LandingIconProps {
  readonly icon: string
  readonly size?: number
  readonly className?: string
  readonly color?: string
}

/** Icono decorativo del sistema de diseño; hereda el color del texto salvo que reciba `color` y respeta `size`. */
export const LandingIcon = ({ icon, size = 20, className, color = 'currentColor' }: LandingIconProps) => (
  <span
    aria-hidden='true'
    className={[styles.icon, className].filter(Boolean).join(' ')}
    style={{ '--icon-size': `${size}px` } as CSSProperties}
  >
    <Icon color={color} icon={icon} size={size} />
  </span>
)
