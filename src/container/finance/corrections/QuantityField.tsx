'use client'

import { QuantityButtonFloat } from 'pkg-components'
import React, {
 useEffect, useRef, useState 
} from 'react'

import styles from './ContentEditor.module.css'

interface QuantityFieldProps { label: string, quantity: number, min: number, max: number, disabled: boolean, onLimit: () => void, onChange: (quantity: number) => void }

/**
 * Selector de cantidad del carrito de la caja. Lo escrito se aplica al momento, acotado a [min, max]: nada queda a
 * medias si se sale sin confirmar. Vacío o 0 espera a Enter o al visto; cancelar devuelve la cantidad anterior.
 * Pedir más de `max` avisa con `onLimit`.
 */
export const QuantityField = ({ label, quantity, min, max, disabled, onLimit, onChange }: QuantityFieldProps) => {
  const box = useRef<HTMLSpanElement>(null)
  const refocus = useRef(false)
  const [editing, setEditing] = useState<{ before: number, draft: number } | null>(null)
  const open = editing !== null
  const clamp = (value: number) => Math.min(max, Math.max(min, value))
  const apply = (value: number) => { if (clamp(value) !== quantity) {onChange(clamp(value))} }
  const close = () => { refocus.current = true; setEditing(null) }

  // El control cambia el botón por un campo: el foco lo sigue al abrir y vuelve al número al cerrar.
  useEffect(() => {
    if (open) {const input = box.current?.querySelector('input'); input?.focus(); input?.select(); return}
    if (refocus.current) {refocus.current = false; box.current?.querySelectorAll('button')[1]?.focus()}
  }, [open])
  useEffect(() => { if (disabled) {setEditing(null)} }, [disabled])

  const step = (event: React.KeyboardEvent) => {
    if (!open || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) {return}
    event.preventDefault()
    if (event.key === 'ArrowUp' && quantity >= max) {
      if (!event.repeat) {onLimit()}
      return
    }
    const next = clamp(quantity + (event.key === 'ArrowUp' ? 1 : -1))
    setEditing(current => current && { ...current, draft: next })
    apply(next)
  }
  // Safari no enfoca los botones al pulsarlos: sin esto, el campo se cerraría antes de que «cancelar» o el visto actúen.
  const keepFocus = (event: React.MouseEvent) => { if (open && (event.target as Element).closest('button')) {event.preventDefault()} }

  return <span ref={box} className={styles.quantity} onKeyDown={step} onMouseDown={keepFocus} onBlur={event => { if (open && !event.currentTarget.contains(event.relatedTarget)) {setEditing(null)} }}>
    <QuantityButtonFloat open editable editing={open} label={label} disabled={disabled} disableDecrement={quantity <= min} disableIncrement={quantity >= max} quantity={editing?.draft ?? quantity} handleIncrementLimit={onLimit}
      handleDecrement={() => { apply(quantity - 1) }} handleIncrement={() => { apply(quantity + 1) }}
      handleToggleEditingStatus={() => { setEditing({ before: quantity, draft: quantity }) }}
      handleChangeQuantity={event => {
        const { value } = event.target
        if (value > max) {onLimit()}
        const draft = value === 0 ? 0 : clamp(value)
        setEditing(current => current && { ...current, draft })
        if (draft > 0) {apply(draft)}
      }}
      handleSuccessUpdateQuantity={() => { if (editing) {apply(editing.draft)} close() }}
      handleCancelUpdateQuantity={() => { if (editing) {apply(editing.before)} close() }} />
  </span>
}
