import { BusinessSolutions } from './components/BusinessSolutions'
import { CallToAction } from './components/CallToAction'
import { Features } from './components/Features'
import { FinancialOverview } from './components/FinancialOverview'
import { Footer } from './components/Footer'
import { FrequentlyAskedQuestions } from './components/FrequentlyAskedQuestions'
import { GettingStarted } from './components/GettingStarted'
import { Header } from './components/Header'
import { Hero } from './components/Hero'
import { PointOfSale } from './components/PointOfSale'
import { TeamManagement } from './components/TeamManagement'
import shared from './shared.module.css'
import styles from './styles.module.css'

/** Landing pública del producto. Server Component: solo Header y Reveal se hidratan. */
export const Landing = () => (
  <div className={`${styles.landing} ${shared.root}`}>
    <a className={styles.skipLink} href='#contenido'>Saltar al contenido</a>
    <Header />
    <main id='contenido' tabIndex={-1}>
      <Hero />
      <Features />
      <PointOfSale />
      <FinancialOverview />
      <TeamManagement />
      <BusinessSolutions />
      <GettingStarted />
      <FrequentlyAskedQuestions />
      <CallToAction />
    </main>
    <Footer />
  </div>
)
