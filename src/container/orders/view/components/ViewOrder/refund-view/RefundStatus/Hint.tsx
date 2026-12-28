'use client'

import { Icon, Tooltip } from 'pkg-components'
import React from 'react'

import styles from './RefundStatus.module.css'

/** Icono de ayuda enfocable con su explicación (teclado y lector de pantalla incluidos). */
export const Hint = ({ text }: { text: string }) => (
  <Tooltip portal position="top" text={text}>
    <span className={styles.hint} tabIndex={0} role="img" aria-label={text}>
      <Icon icon="IconInfo" size={12} color="currentColor" />
    </span>
  </Tooltip>
)
