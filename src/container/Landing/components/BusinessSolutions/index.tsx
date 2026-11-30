import { BUSINESS_TYPES } from '../../constants/content'
import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

export const BusinessSolutions = () => (
  <section aria-labelledby='solutions-title' className={`${shared.section} ${shared.sectionSubtle}`} id='soluciones'>
    <div className={shared.container}>
      <Reveal className={shared.sectionHeaderCenter}>
        <p className={shared.eyebrow}>Soluciones</p>
        <h2 className={shared.title} id='solutions-title'>Hecho para negocios de verdad, de cualquier tipo</h2>
        <p className={shared.lead}>
          Las mismas herramientas se adaptan a tu operación: activa lo que necesitas y deja de
          lado lo que no.
        </p>
      </Reveal>

      <ul className={styles.grid}>
        {BUSINESS_TYPES.map((business, index) => (
          <li key={business.title}>
            <Reveal className={styles.cardWrap} delay={(index % 3) * 80}>
              <article className={styles.card}>
                <div aria-hidden='true' className={styles.art} data-variant={index % 3}>
                  <span className={styles.artIcon}><LandingIcon icon={business.icon} size={34} /></span>
                  <span className={styles.artRing} />
                </div>
                <h3 className={styles.title}>{business.title}</h3>
                <p className={styles.text}>{business.description}</p>
                <ul aria-label={`Herramientas para ${business.title.toLowerCase()}`} className={styles.tags}>
                  {business.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
                </ul>
              </article>
            </Reveal>
          </li>
        ))}
      </ul>
    </div>
  </section>
)
