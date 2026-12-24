import Link from 'next/link'
import { LOGO_COLOR } from 'pkg-components/assets/icons/logoPath'
import { ROUTES } from 'pkg-components/utils'

import { BRAND_NAME } from '@/utils/brand'

import { LandingIcon } from '../LandingIcon'
import styles from './styles.module.css'

interface BrandProps {
  readonly className?: string
}

export const Brand = ({ className }: BrandProps) => (
  <Link aria-label={`${BRAND_NAME}, ir al inicio`} className={[styles.brand, className].filter(Boolean).join(' ')} href={ROUTES.index}>
    <LandingIcon color={LOGO_COLOR} icon='IconLogo' size={96} />
  </Link>
)
