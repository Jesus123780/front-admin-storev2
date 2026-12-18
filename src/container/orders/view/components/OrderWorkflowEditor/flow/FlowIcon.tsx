'use client'

import { Icon } from 'pkg-components'
import React from 'react'

import styles from './flow.module.css'

type Name = 'IconMiniCheck' | 'IconPlus' | 'IconReload' | 'IconArrowRight' | 'IconWarning' | 'IconSuccess' | 'IconInfo' | 'IconEdit' | 'IconLock'

/** Decorative pkg-components icon that takes the color of its text (the label carries the meaning). */
export const FlowIcon = ({ name, size = 14 }: { name: Name, size?: number }) => (
  <span className={styles.icon} aria-hidden="true">
    <Icon icon={name} size={size} color="currentColor" style={{ cursor: 'inherit' }} />
  </span>
)
