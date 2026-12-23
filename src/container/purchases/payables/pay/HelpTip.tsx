'use client'

import { Icon, Tooltip } from 'pkg-components'

import styles from './pay.module.css'

interface HelpTipProps {
  /** Concepto que explica; completa el nombre accesible («Qué es …»). */
  label: string
  text: string
}

/** Icono de información con la explicación del concepto; accesible con teclado y al tocar. */
export const HelpTip = ({ label, text }: HelpTipProps) => (
  <Tooltip portal position='top' text={text}>
    <button aria-label={`Qué es ${label}`} className={styles.helpTip} type='button'>
      <Icon color='currentColor' icon='IconInfo' size={14} />
    </button>
  </Tooltip>
)
