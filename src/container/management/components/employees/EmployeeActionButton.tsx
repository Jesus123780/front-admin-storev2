'use client'

import { Icon } from 'pkg-components'
import {
  useEffect, useId, useLayoutEffect, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import styles from './styles.module.css'

export interface EmployeeRowAction {
  id: string
  column: number
  label: string
  icon: string
  run: () => void
  danger?: boolean
}

interface Props {
  action: EmployeeRowAction
  employeeName: string
  compact: boolean
}

export function EmployeeActionButton({ action, employeeName, compact }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const tooltip = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(false)
  const showTooltip = shown && !compact

  useLayoutEffect(() => {
    const anchor = button.current
    const tip = tooltip.current
    if (!showTooltip || !anchor || !tip) {return}

    const bounds = anchor.getBoundingClientRect()
    const { width, height } = tip.getBoundingClientRect()
    const gap = 8
    const left = Math.max(gap, Math.min(bounds.left + (bounds.width - width) / 2, document.documentElement.clientWidth - width - gap))
    const above = bounds.top - height - gap
    const top = above >= gap ? above : Math.max(gap, Math.min(bounds.bottom + gap, window.innerHeight - height - gap))
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
  }, [showTooltip, action.label])

  useEffect(() => {
    if (!showTooltip) {return}
    const hide = () => setShown(false)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') {hide()} }
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('keydown', onKey)
    }
  }, [showTooltip])

  return (
    <>
      <button
        aria-label={`${action.label}: ${employeeName}`}
        aria-describedby={showTooltip ? id : undefined}
        className={compact ? styles.named_action : styles.icon_action}
        data-danger={action.danger || undefined}
        ref={button}
        type='button'
        onBlur={() => setShown(false)}
        onFocus={event => { if (!compact && event.currentTarget.matches(':focus-visible')) {setShown(true)} }}
        onPointerEnter={event => { if (!compact && event.pointerType === 'mouse' && !event.currentTarget.matches(':disabled')) {setShown(true)} }}
        onPointerLeave={() => { if (!button.current?.matches(':focus-visible')) {setShown(false)} }}
        onClick={() => {
          setShown(false)
          action.run()
        }}
      >
        <Icon color='currentColor' icon={action.icon} size={18} />
        {compact && <span>{action.label}</span>}
      </button>
      {showTooltip && createPortal(
        <span className={styles.action_tooltip} id={id} ref={tooltip} role='tooltip'>{action.label}</span>,
        document.body
      )}
    </>
  )
}
