import Link from 'next/link'
import { ROUTES } from 'pkg-components/utils'

import { LandingIcon } from '../LandingIcon'
import styles from './styles.module.css'

interface BrandProps {
  readonly className?: string
}

export const Brand = ({ className }: BrandProps) => (
  <Link aria-label='Venty, ir al inicio' className={[styles.brand, className].filter(Boolean).join(' ')} href={ROUTES.index}>
    <LandingIcon icon='IconLogo' size={96} />
  </Link>
)
