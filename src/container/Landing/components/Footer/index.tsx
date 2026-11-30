import Link from 'next/link'
import { ROUTES } from 'pkg-components/utils'

import { BRAND_NAME } from '@/utils/brand'

import { NAV_ITEMS } from '../../constants/content'
import shared from '../../shared.module.css'
import { Brand } from '../Brand'
import styles from './styles.module.css'

const PRODUCT_LINKS = [
  { label: 'Punto de venta', href: '#punto-de-venta' },
  { label: 'Control financiero', href: '#finanzas' },
  { label: 'Equipo y permisos', href: '#equipo' },
  { label: 'Preguntas frecuentes', href: '#preguntas' }
] as const

export const Footer = () => (
  <footer className={styles.footer}>
    <div className={`${shared.container} ${styles.grid}`}>
      <div className={styles.about}>
        <Brand />
        <p className={styles.tagline}>
          Vende, administra y controla tu negocio desde un solo lugar.
        </p>
      </div>

      <nav aria-labelledby='footer-product' className={styles.column}>
        <h2 className={styles.heading} id='footer-product'>Producto</h2>
        <ul>
          {PRODUCT_LINKS.map((link) => (
            <li key={link.href}><a className={styles.link} href={link.href}>{link.label}</a></li>
          ))}
        </ul>
      </nav>

      <nav aria-labelledby='footer-explore' className={styles.column}>
        <h2 className={styles.heading} id='footer-explore'>Explora</h2>
        <ul>
          {NAV_ITEMS.map((item) => (
            <li key={item.sectionId}><a className={styles.link} href={`#${item.sectionId}`}>{item.label}</a></li>
          ))}
        </ul>
      </nav>

      <nav aria-labelledby='footer-access' className={styles.column}>
        <h2 className={styles.heading} id='footer-access'>Plataforma</h2>
        <ul>
          <li><Link className={styles.link} href={ROUTES.login}>Iniciar sesión</Link></li>
          <li><Link className={styles.link} href={ROUTES.register}>Crear cuenta</Link></li>
          <li><Link className={styles.link} href={ROUTES['forgot-password']}>Recuperar contraseña</Link></li>
        </ul>
      </nav>
    </div>
    <div className={`${shared.container} ${styles.bottom}`}>
      <p>© {new Date().getFullYear()} {BRAND_NAME}. Todos los derechos reservados.</p>
    </div>
  </footer>
)
