'use client'

import type { OrderBoardSortMode } from 'npm-pkg-hook'
import {
  type CSSProperties, type FocusEvent, type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import styles from './styles.module.css'

const OPTIONS: Array<{ mode: OrderBoardSortMode, title: string, hint: string }> = [
  { mode: 'MANUAL', title: 'Manual', hint: 'Queda como lo organizas al arrastrar. Los pedidos nuevos entran arriba.' },
  { mode: 'DATE', title: 'Por fecha', hint: 'Siempre los más recientes arriba. No se reordena a mano.' }
]

const MENU_WIDTH = 264
const GAP = 6

/**
 * Menu position from the trigger, in the viewport: the board scrolls horizontally (overflow
 * clips anything inside it), so the menu lives in document.body. Right-aligned to the trigger,
 * kept inside the viewport, and above it when there is no room below.
 */
function menuPosition (trigger: DOMRect, height: number): CSSProperties {
  const margin = 8
  const left = Math.min(Math.max(margin, trigger.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - margin)
  const below = trigger.bottom + GAP
  const top = below + height > window.innerHeight - margin && trigger.top - GAP - height > margin
    ? trigger.top - GAP - height
    : below
  return { position: 'fixed', top, left, width: MENU_WIDTH }
}

const ManualGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M5 2.5v11M2.5 5 5 2.5 7.5 5M11 13.5v-11M8.5 11l2.5 2.5 2.5-2.5" />
  </svg>
)
const DateGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
  </svg>
)

export interface ColumnSortMenuProps {
  columnTitle: string
  mode: OrderBoardSortMode
  /** Absent: read only (the button only tells the current order). */
  onChange?: (mode: OrderBoardSortMode) => void
  saving?: boolean
}

/** Order of one board column: its current mode as a small icon button, the choice in a menu. */
export function ColumnSortMenu ({ columnTitle, mode, onChange, saving = false }: ColumnSortMenuProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [style, setStyle] = useState<CSSProperties>({ position: 'fixed', top: -9999, left: -9999, width: MENU_WIDTH })

  // Follow the trigger while open (page or board scroll, resize).
  useLayoutEffect(() => {
    if (!open) { return }
    const place = () => {
      const trigger = buttonRef.current?.getBoundingClientRect()
      if (trigger) { setStyle(menuPosition(trigger, menuRef.current?.offsetHeight ?? 0)) }
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])
  const menuId = useId()
  const current = OPTIONS.find(option => option.mode === mode) ?? OPTIONS[0]

  useEffect(() => {
    if (!open) { return }
    const close = (event: PointerEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) { setOpen(false) }
    }
    document.addEventListener('pointerdown', close)
    // Focus the checked option so arrows and Enter work at once.
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const choose = (next: OrderBoardSortMode) => {
    setOpen(false)
    buttonRef.current?.focus()
    if (next !== mode) { onChange?.(next) }
  }

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    // Tab would leave the menu (it lives at the end of body) and keep it open: close it and go back to the trigger.
    if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); setOpen(false); buttonRef.current?.focus() }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
    }
  }

  // Focus moved somewhere else (not a click on a non-focusable spot: pointerdown handles that).
  const onMenuBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null
    // The trigger toggles it on click: closing here would make that click reopen it.
    if (next && !menuRef.current?.contains(next) && !rootRef.current?.contains(next)) { setOpen(false) }
  }

  const label = `Orden de ${columnTitle}: ${current.title.toLowerCase()}`
  return (
    <div ref={rootRef} className={styles.root}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-label={onChange ? `${label}. Cambiar orden` : label}
        title={onChange ? `${current.title}: ${current.hint}` : label}
        aria-haspopup={onChange ? 'menu' : undefined}
        aria-expanded={onChange ? open : undefined}
        aria-controls={open ? menuId : undefined}
        aria-busy={saving}
        // Not `disabled` while saving: the focus that choose() gives back would fall to body.
        aria-disabled={saving || undefined}
        disabled={!onChange}
        data-mode={mode}
        onClick={() => { if (!saving) { setOpen(value => !value) } }}
      >
        {mode === 'DATE' ? <DateGlyph /> : <ManualGlyph />}
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div ref={menuRef} id={menuId} role="menu" aria-label={`Orden de ${columnTitle}`} className={styles.menu} style={style} onKeyDown={onMenuKey} onBlur={onMenuBlur}>
          <p className={styles.heading} aria-hidden="true">Ordenar tarjetas</p>
          {OPTIONS.map(option => (
            <button
              key={option.mode}
              type="button"
              role="menuitemradio"
              aria-checked={option.mode === mode}
              className={styles.option}
              tabIndex={-1}
              onClick={() => choose(option.mode)}
            >
              <span className={styles.glyph} aria-hidden="true">{option.mode === 'DATE' ? <DateGlyph /> : <ManualGlyph />}</span>
              <span className={styles.text}>
                <strong>{option.title}</strong>
                <span>{option.hint}</span>
              </span>
              <span className={styles.check} aria-hidden="true" />
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  )
}
