'use client'

import { CopyToClipboard } from 'pkg-components'
import type { ReactNode } from 'react'

import styles from '../styles.module.css'

interface CopyValueProps {
  /** Texto que se copia al portapapeles (sin prefijos ni formato visual). */
  text: string
  /** Nombre accesible del botón, p. ej. "Copiar teléfono". */
  label: string
  /** Presentación del valor; el botón de copiar se muestra a su lado. */
  children: ReactNode
}

/**
 * Valor con botón de copiar (CopyToClipboard de pkg-components, variante compacta).
 * La presentación del valor la define quien lo usa; aquí solo se añade la acción.
 */
export const CopyValue = ({ text, label, children }: CopyValueProps) => (
  <span className={styles.copyValue}>
    <span className={styles.copyValueContent}>{children}</span>
    <span className={styles.copyValueAction}>
      <CopyToClipboard
        compact
        copiedMessage='Copiado'
        label={label}
        showText={false}
        text={text}
      />
    </span>
  </span>
)
