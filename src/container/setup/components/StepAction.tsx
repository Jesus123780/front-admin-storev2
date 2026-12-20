'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

interface StepActionProps {
  ariaLabel: string
  className: string
  href: string
  /** Abre el flujo en el lugar (p. ej. el modal de «Nuevo producto») en vez de navegar a `href`. */
  onOpen?: () => void
  children: ReactNode
}

export const StepAction = ({ ariaLabel, className, href, onOpen, children }: StepActionProps) => (onOpen
  ? <button aria-haspopup='dialog' aria-label={ariaLabel} className={className} onClick={onOpen} type='button'>{children}</button>
  : <Link aria-label={ariaLabel} className={className} href={href}>{children}</Link>)
