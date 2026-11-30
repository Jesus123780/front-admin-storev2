'use client'

import {
 type CSSProperties, type ReactNode, useEffect, useRef, useState 
} from 'react'

import styles from './styles.module.css'

interface RevealProps {
  readonly children: ReactNode
  readonly className?: string
  /** Retraso en ms para escalonar apariciones. */
  readonly delay?: number
}

/**
 * Aparición progresiva al entrar en el viewport.
 * Expone `data-reveal="visible"` para que los hijos encadenen sus animaciones.
 * El contenido es interactivo desde el primer render (solo cambia opacity/transform).
 */
export const Reveal = ({ children, className, delay = 0 }: RevealProps) => {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) {return undefined}
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const style = delay > 0 ? ({ '--reveal-delay': `${delay}ms` } as CSSProperties) : undefined

  return (
    <div
      ref={ref}
      className={[styles.reveal, className].filter(Boolean).join(' ')}
      data-reveal={visible ? 'visible' : 'pending'}
      style={style}
    >
      {children}
    </div>
  )
}
