import { type RefObject, useEffect } from 'react'

/**
 * Publica `--refund-fit-height`: el alto realmente libre entre el borde superior del elemento y el borde
 * inferior de su contenedor con scroll (descuenta cabecera, migas y márgenes del layout, sea cual sea su alto).
 */
export function useFitScrollParent(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el || typeof window === 'undefined') return
    let parent: HTMLElement | null = el.parentElement
    while (parent && parent !== document.body) {
      const overflowY = window.getComputedStyle(parent).overflowY
      if (overflowY === 'auto' || overflowY === 'scroll') break
      parent = parent.parentElement
    }
    const bottomOf = () => (parent && parent !== document.body ? parent.getBoundingClientRect().bottom : window.innerHeight)
    const measure = () => {
      const free = Math.floor(bottomOf() - el.getBoundingClientRect().top)
      if (free > 240) el.style.setProperty('--refund-fit-height', `${free}px`)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (parent && parent !== document.body) observer?.observe(parent)
    observer?.observe(document.body)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [ref])
}
