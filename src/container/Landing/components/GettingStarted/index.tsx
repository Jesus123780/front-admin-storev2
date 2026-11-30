import Link from 'next/link'
import { ROUTES } from 'pkg-components/utils'

import { GETTING_STARTED } from '../../constants/content'
import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

export const GettingStarted = () => (
  <section aria-labelledby='start-title' className={shared.section} id='como-funciona'>
    <div className={shared.container}>
      <Reveal className={shared.sectionHeader}>
        <p className={shared.eyebrow}>Primeros pasos</p>
        <h2 className={shared.title} id='start-title'>De la cuenta a tu primera venta</h2>
        <p className={shared.lead}>
          Un registro guiado que te dice cuánto falta y guarda tu avance. Sin instalaciones
          complicadas.
        </p>
      </Reveal>

      <ol className={styles.steps}>
        {GETTING_STARTED.map((step, index) => (
          <li className={styles.stepItem} key={step.title}>
            <Reveal className={styles.step} delay={index * 90}>
              <span aria-hidden='true' className={styles.number}>{String(index + 1).padStart(2, '0')}</span>
              <h3 className={styles.title}>{step.title}</h3>
              <p className={styles.text}>{step.description}</p>
            </Reveal>
          </li>
        ))}
      </ol>

      <Reveal className={styles.footer}>
        <Link className={shared.buttonPrimary} href={ROUTES.register}>
          Empezar ahora
          <LandingIcon icon='IconArrowRight' size={16} />
        </Link>
        <p className={styles.note}>¿Ya tienes cuenta? <Link className={styles.link} href={ROUTES.login}>Inicia sesión</Link></p>
      </Reveal>
    </div>
  </section>
)
