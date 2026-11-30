'use client'

import Link from 'next/link'
import { ROUTES } from 'pkg-components/utils'
import {
 type CSSProperties, type KeyboardEvent, useCallback, useEffect, useId, useRef, useState 
} from 'react'

import { NAV_ITEMS } from '../../constants/content'
import shared from '../../shared.module.css'
import type { SectionId } from '../../types'
import { Brand } from '../Brand'
import styles from './styles.module.css'

const DESKTOP_QUERY = '(min-width: 64em)'
const FOCUSABLE = 'a[href], button:not([disabled])'

export const Header = () => {
  const panelId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [activeId, setActiveId] = useState<SectionId | null>(null)

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) {toggleRef.current?.focus()}
  }, [])

  // Sombra/blur del header al desplazarse.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Sección activa para el estado "actual" de la navegación.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {return undefined}
    const navIds = new Set<string>(NAV_ITEMS.map(({ sectionId }) => sectionId))
    // Se observan todas las secciones para limpiar el estado fuera de las enlazadas.
    const sections = document.querySelectorAll<HTMLElement>('main > section')
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((entry) => entry.isIntersecting)
        if (!hit) {return}
        const { id } = hit.target
        setActiveId(navIds.has(id) ? id as SectionId : null)
      },
      { rootMargin: '-45% 0px -50% 0px' }
    )
    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [])

  // Menú móvil: bloqueo de scroll, foco inicial y cierre al pasar a escritorio.
  useEffect(() => {
    if (!open) {return undefined}
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()

    const media = window.matchMedia(DESKTOP_QUERY)
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) {setOpen(false)}
    }
    media.addEventListener('change', onChange)
    return () => {
      document.body.style.overflow = overflow
      media.removeEventListener('change', onChange)
    }
  }, [open])

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!open) {return}
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
      return
    }
    if (event.key !== 'Tab') {return}
    // Mantiene el foco dentro del botón + panel mientras el menú está abierto.
    const focusables = [
      toggleRef.current,
      ...Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    ].filter((node): node is HTMLElement => node !== null)
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <header
      className={styles.header}
      data-open={open}
      data-scrolled={scrolled}
      onKeyDown={handleKeyDown}
    >
      <div className={`${shared.container} ${styles.bar}`}>
        <Brand />

        <nav aria-label='Principal' className={styles.desktopNav}>
          <ul className={styles.navList}>
            {NAV_ITEMS.map(({ label, sectionId }) => (
              <li key={sectionId}>
                <a
                  aria-current={activeId === sectionId ? 'location' : undefined}
                  className={styles.navLink}
                  href={`#${sectionId}`}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.actions}>
          <Link className={styles.loginLink} href={ROUTES.login}>
            Iniciar sesión
          </Link>
          <Link className={`${shared.buttonPrimary} ${styles.cta}`} href={ROUTES.register}>
            Crear cuenta
          </Link>
          <button
            ref={toggleRef}
            aria-controls={panelId}
            aria-expanded={open}
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
            className={styles.toggle}
            onClick={() => setOpen((value) => !value)}
            type='button'
          >
            <span aria-hidden='true' className={styles.toggleBars} />
          </button>
        </div>
      </div>

      <div
        ref={panelRef}
        className={styles.panel}
        id={panelId}
      >
        <nav aria-label='Principal móvil' className={shared.container}>
          <ul className={styles.panelList}>
            {NAV_ITEMS.map(({ label, sectionId }, index) => (
              <li key={sectionId} style={{ '--item-index': index } as CSSProperties}>
                <a className={styles.panelLink} href={`#${sectionId}`} onClick={() => close(false)}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <div className={styles.panelActions}>
            <Link className={shared.buttonSecondary} href={ROUTES.login} onClick={() => close(false)}>
              Iniciar sesión
            </Link>
            <Link className={shared.buttonPrimary} href={ROUTES.register} onClick={() => close(false)}>
              Crear cuenta
            </Link>
          </div>
        </nav>
      </div>
      <button
        aria-hidden='true'
        className={styles.scrim}
        onClick={() => close(false)}
        tabIndex={-1}
        type='button'
      />
    </header>
  )
}
