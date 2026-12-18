'use client'

import React from 'react'

import type { FlowMode } from '../flow-rules'
import styles from './flow.module.css'
import { FlowIcon } from './FlowIcon'

const MODES: Array<{ id: FlowMode; title: string; example: string }> = [
  { id: 'free', title: 'Libre', example: 'Mueves el pedido a cualquier etapa, cuando quieras.' },
  { id: 'ordered', title: 'Paso a paso', example: 'El pedido avanza en el orden de tus etapas, una tras otra.' },
  { id: 'custom', title: 'A mi manera', example: 'Tú eliges a dónde puede pasar el pedido desde cada etapa.' }
]

/** Tiny drawing of each mode: dots are stages, lines the moves allowed. */
const Glyph = ({ mode }: { mode: FlowMode }) => (
  <svg className={styles.modeGlyph} viewBox="0 0 64 28" aria-hidden="true" focusable="false">
    {mode === 'free' && (
      <>
        <path d="M10 8 L32 20 L54 8 M10 8 L54 8 M10 20 L54 20 M10 20 L32 8 L54 20" />
        {[[10, 8], [32, 8], [54, 8], [10, 20], [32, 20], [54, 20]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />)}
      </>
    )}
    {mode === 'ordered' && (
      <>
        <path d="M8 14 H56" />
        <path d="M23 10 L27 14 L23 18 M41 10 L45 14 L41 18" />
        {[8, 32, 56].map(x => <circle key={x} cx={x} cy="14" r="3.5" />)}
      </>
    )}
    {mode === 'custom' && (
      <>
        <path d="M8 14 L30 6 M8 14 L30 22 M30 6 L56 14 M30 22 L56 14" />
        {[[8, 14], [30, 6], [30, 22], [56, 14]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />)}
      </>
    )}
  </svg>
)

interface Props {
  value: FlowMode
  onChange: (mode: FlowMode) => void
  disabled?: boolean
}

/** First decision, as a choice between three recognizable pictures (radio group, arrow keys work). */
export function FlowModePicker ({ value, onChange, disabled = false }: Props) {
  const select = (index: number, focusFrom?: HTMLElement) => {
    if (disabled) { return }
    const next = (index + MODES.length) % MODES.length
    onChange(MODES[next].id)
    // Roving focus: the newly checked option takes the focus (radio group pattern).
    focusFrom?.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus()
  }

  return (
    <div className={styles.modes} role="radiogroup" aria-label="Cómo se mueven los pedidos entre tus etapas">
      {MODES.map((mode, index) => {
        const checked = mode.id === value
        return (
          <button
            key={mode.id}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            className={`${styles.mode} ${styles.traceable}`}
            data-checked={checked}
            data-active={checked}
            onClick={() => select(index)}
            onKeyDown={event => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); select(index + 1, event.currentTarget) }
              if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); select(index - 1, event.currentTarget) }
            }}
          >
            <span className={styles.modeTop}>
              <Glyph mode={mode.id} />
              <span className={styles.modeCheck} aria-hidden="true">{checked && <FlowIcon name="IconMiniCheck" size={12} />}</span>
            </span>
            <span className={styles.modeTitle}>{mode.title}</span>
            <span className={styles.modeExample}>{mode.example}</span>
          </button>
        )
      })}
    </div>
  )
}
