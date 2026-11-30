import Link from 'next/link'
import { ROUTES } from 'pkg-components/utils'

import { BRAND_NAME } from '@/utils/brand'

import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

const RECEIPT_ICONS = ['IconSales', 'IconInventory', 'IconWallet', 'IconUser', 'IconChart'] as const

export const CallToAction = () => (
  <section aria-labelledby='cta-title' className={styles.section}>
    <div className={shared.container}>
      <Reveal className={styles.panel}>
        <div aria-hidden='true' className={styles.decor}>
          {RECEIPT_ICONS.map((icon) => (
            <span className={styles.decorIcon} key={icon}><LandingIcon icon={icon} size={22} /></span>
          ))}
        </div>
        <div className={styles.copy}>
          <h2 className={styles.title} id='cta-title'>Tu próximo gran negocio comienza aquí.</h2>
          <p className={styles.lead}>
            Administra, vende y haz crecer tu comercio con {BRAND_NAME}. Crea tu cuenta y configura tu
            tienda en minutos.
          </p>
          <div className={styles.actions}>
            <Link className={`${shared.button} ${shared.buttonLarge} ${styles.primary}`} href={ROUTES.register}>
              Crear mi comercio
              <LandingIcon icon='IconArrowRight' size={16} />
            </Link>
            <Link className={`${shared.button} ${shared.buttonLarge} ${styles.secondary}`} href={ROUTES.login}>
              Ya tengo cuenta
            </Link>
          </div>
        </div>
      </Reveal>
    </div>
  </section>
)
