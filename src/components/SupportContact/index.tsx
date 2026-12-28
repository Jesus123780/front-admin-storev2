'use client'

import { Icon } from 'pkg-components'

import pkg from '../../../package.json'
import { SUPPORT_CONTACT, supportWhatsappUrl } from '../../utils/support/contact'
import styles from './styles.module.css'

interface Props {
  /** What the person was doing; it starts the message. */
  topic: string
}

/**
 * How to reach support. The message carries the version only: no store, person or sale. The e-mail is text because the
 * desktop app opens nothing but web pages.
 */
export const SupportContact = ({ topic }: Props) => (
  <aside aria-label='Soporte' className={styles.support}>
    <strong className={styles.title}>¿Necesitas ayuda?</strong>
    <a
      className={styles.link}
      href={supportWhatsappUrl(`Hola, necesito ayuda con ${topic}. Versión ${pkg.version}.`)}
      rel='noopener noreferrer'
      target='_blank'
    >
      <Icon color='currentColor' icon='IconWhatsApp' size={16} />
      <span>WhatsApp {SUPPORT_CONTACT.whatsappLabel}</span>
    </a>
    <span className={styles.email}>{SUPPORT_CONTACT.email}</span>
  </aside>
)
