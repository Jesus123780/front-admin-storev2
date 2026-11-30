import { BRAND_NAME } from '@/utils/brand'

import { FAQS } from '../../constants/content'
import shared from '../../shared.module.css'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

/**
 * Acordeón nativo (<details>/<summary>): accesible por teclado y lector de pantalla
 * sin JavaScript. `Options` de pkg-components es un acordeón de navegación lateral
 * con estado controlado, por eso no se reutiliza aquí.
 */
export const FrequentlyAskedQuestions = () => (
  <section aria-labelledby='faq-title' className={`${shared.section} ${shared.sectionSubtle}`} id='preguntas'>
    <div className={`${shared.container} ${styles.layout}`}>
      <Reveal className={styles.intro}>
        <p className={shared.eyebrow}>Preguntas frecuentes</p>
        <h2 className={shared.title} id='faq-title'>Resolvemos tus dudas</h2>
        <p className={shared.lead}>
          Lo que más nos preguntan antes de empezar con {BRAND_NAME}.
        </p>
      </Reveal>

      <Reveal className={styles.list} delay={80}>
        {FAQS.map((faq, index) => (
          <details className={styles.item} key={faq.question} open={index === 0}>
            <summary className={styles.summary}>
              <span>{faq.question}</span>
              <span aria-hidden='true' className={styles.marker} />
            </summary>
            <p className={styles.answer}>{faq.answer}</p>
          </details>
        ))}
      </Reveal>
    </div>
  </section>
)
