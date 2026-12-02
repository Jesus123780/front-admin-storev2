'use client'

import {
 type MouseEvent, type PointerEvent, useCallback, useEffect, useRef, useState 
} from 'react'

import { ACTIONS } from '../../../helpers'
import type { PermissionMatrixRow, RolePermissions } from '../../../types'
import {
 type Cell, type Range, selectedFor 
} from './selection'

interface Gesture extends Range {
  id: number
  rows: PermissionMatrixRow[]
  original: RolePermissions
  table: HTMLTableElement
}

function cellAt(table: HTMLTableElement, target: Element | null): Cell | null {
  const cell = target?.closest<HTMLElement>('td[data-row][data-column]')
  if (!cell || cell.closest('table') !== table) {return null}
  return { row: Number(cell.dataset.row), column: Number(cell.dataset.column) }
}

function edgeSpeed(distance: number, size: number): number {
  const edge = Math.min(36, size / 4)
  if (distance < 0 || distance > size || edge <= 0) {return 0}
  if (distance < edge) {return -(1 - distance / edge)}
  if (size - distance < edge) {return 1 - (size - distance) / edge}
  return 0
}

export function usePermissionRange(rows: PermissionMatrixRow[], value: RolePermissions, disabled: boolean,
  commit: (range: Range) => void) {
  const live = useRef<Gesture | null>(null)
  const point = useRef<{ x: number, y: number } | null>(null)
  const frame = useRef(0)
  const skipClick = useRef(false)
  const [preview, setPreview] = useState<Range | null>(null)

  const cancel = useCallback(() => {
    const gesture = live.current
    live.current = null
    point.current = null
    cancelAnimationFrame(frame.current)
    frame.current = 0
    if (gesture?.table.hasPointerCapture(gesture.id)) {gesture.table.releasePointerCapture(gesture.id)}
    setPreview(null)
  }, [])

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && live.current) {
        event.preventDefault()
        event.stopPropagation()
        cancel()
      }
    }
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
      cancel()
    }
  }, [rows, value, disabled, cancel])

  function updateEnd(gesture: Gesture, x: number, y: number) {
    const end = cellAt(gesture.table, document.elementFromPoint(x, y))
    if (end && (end.row !== gesture.end.row || end.column !== gesture.end.column)) {
      gesture.end = end
      setPreview({ ...gesture })
    }
    return end
  }

  // Scroll only the matrix. Stop the animation loop at its real boundaries.
  function scrollEdge(now: number, previous = now - 16) {
    frame.current = 0
    const gesture = live.current
    const cursor = point.current
    const viewport = gesture?.table.parentElement
    if (!gesture || !cursor || !viewport) {return}
    const rect = viewport.getBoundingClientRect()
    if (cursor.x < rect.left || cursor.x > rect.right || cursor.y < rect.top || cursor.y > rect.bottom) {return}
    const dt = Math.min(32, now - previous)
    const left = viewport.scrollLeft
    const top = viewport.scrollTop
    viewport.scrollLeft += Math.round(edgeSpeed(cursor.x - rect.left, rect.width) * dt * 0.55)
    viewport.scrollTop += Math.round(edgeSpeed(cursor.y - rect.top, rect.height) * dt * 0.55)
    if (viewport.scrollLeft !== left || viewport.scrollTop !== top) {
      updateEnd(gesture, cursor.x, cursor.y)
      frame.current = requestAnimationFrame(time => scrollEdge(time, now))
    }
  }

  function down(event: PointerEvent<HTMLTableElement>) {
    if (live.current) {return}
    skipClick.current = false
    if (disabled || event.pointerType !== 'mouse' || event.button !== 0 || !event.isPrimary) {return}
    const table = event.currentTarget
    const start = cellAt(table, event.target as Element)
    if (!start) {return}
    const row = rows[start.row]
    const action = ACTIONS[start.column]
    if (!row || row.legacy || !row.actions.includes(action)) {return}
    event.preventDefault()
    const input = (event.target as Element).closest('td')?.querySelector('input')
    input?.focus({ preventScroll: true })
    const gesture = { id: event.pointerId, table, start, end: start, rows, original: value,
      checked: !selectedFor(value, row.subject).includes(action) }
    live.current = gesture
    skipClick.current = true
    table.setPointerCapture(event.pointerId)
    setPreview({ ...gesture })
  }

  function move(event: PointerEvent<HTMLTableElement>) {
    const gesture = live.current
    if (!gesture || gesture.id !== event.pointerId) {return}
    point.current = { x: event.clientX, y: event.clientY }
    updateEnd(gesture, event.clientX, event.clientY)
    if (!frame.current) {frame.current = requestAnimationFrame(time => scrollEdge(time))}
  }

  function up(event: PointerEvent<HTMLTableElement>) {
    const gesture = live.current
    if (!gesture || gesture.id !== event.pointerId) {return}
    const end = updateEnd(gesture, event.clientX, event.clientY)
    cancel()
    if (end && !disabled && rows === gesture.rows && value === gesture.original) {commit({ ...gesture, end })}
  }

  function interrupt(event: PointerEvent<HTMLTableElement>) {
    if (live.current?.id === event.pointerId) {cancel()}
  }

  function click(event: MouseEvent<HTMLTableElement>) {
    if (skipClick.current && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
    skipClick.current = false
  }

  return {
    preview,
    handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: interrupt,
      onLostPointerCapture: interrupt, onClickCapture: click }
  }
}
