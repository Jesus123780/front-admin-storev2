import Link from 'next/link'
import { ROUTES } from 'pkg-components/utils'

import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { ProductPreview } from '../ProductPreview'
import styles from './styles.module.css'

const PROOF_POINTS = [
  'Registro guiado en 5 pasos',
  'Permisos por empleado',
  'Para cualquier tipo de comercio'
] as const

export const Hero = () => (
  <section aria-labelledby='hero-title' className={styles.hero}>
    <div aria-hidden='true' className={styles.backdrop} />
    <div className={`${shared.container} ${styles.grid}`}>
      <div className={styles.copy}>
        <p className={styles.pill}>
          <span className={styles.pillDot} />
          POS · Inventario · Finanzas · Equipo
        </p>
        <h1 className={styles.title} id='hero-title'>
          Todo tu negocio.
          <span className={styles.titleAccent}> En un solo lugar.</span>
        </h1>
        <p className={styles.lead}>
          Vende, controla tu inventario, cuadra la caja y gestiona a tu equipo desde una
          plataforma pensada para comercios que quieren crecer con orden.
        </p>
        <div className={styles.ctas}>
          <Link className={`${shared.buttonPrimary} ${shared.buttonLarge}`} href={ROUTES.register}>
            Crear mi comercio
            <LandingIcon icon='IconArrowRight' size={16} />
          </Link>
          <a className={`${shared.buttonSecondary} ${shared.buttonLarge}`} href='#funcionalidades'>
            Explorar funcionalidades
          </a>
        </div>
        <ul className={styles.proof}>
          {PROOF_POINTS.map((point) => (
            <li key={point}>
              <LandingIcon className={styles.check} icon='IconMiniCheck' size={14} />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <ProductPreview />
    </div>
  </section>
)
