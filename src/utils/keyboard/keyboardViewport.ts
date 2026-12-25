/**
 * Keeps the focused field visible while a touch keyboard is open.
 *
 * - Android (`interactiveWidget: 'resizes-content'`): the browser already shrinks the layout; the inset stays 0.
 * - iOS and browsers without that option: the keyboard covers the page; `--keyboard-inset` is the covered height.
 *
 * In both cases `<html data-keyboard='open'>` lets styles compact or hide bars anchored to the bottom.
 */

/** Browser bars hide less than this; a touch keyboard is always taller. */
const MIN_KEYBOARD_HEIGHT = 120
/** Between two fields the focus leaves for an instant: wait before treating the keyboard as closed. */
const FOCUS_SETTLE_MS = 100
/** Android closes the keyboard after the focus leaves: only then is the page height measured again. */
const BASELINE_SETTLE_MS = 500
/** Undoing the zoom leaves rounding noise. */
const HEIGHT_TOLERANCE = 2
const FIELD_MARGIN = 8

const NON_TEXT_INPUTS = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'
])

export interface KeyboardMeasure {
  /** Page height without keyboard. */
  baseline: number
  /** Current page height (`100dvh`). */
  layoutHeight: number
  viewport: { height: number, offsetTop: number, scale: number }
}

export const resolveKeyboard = ({ baseline, layoutHeight, viewport }: KeyboardMeasure): { open: boolean, inset: number } => {
  // iOS zooms into small fields: undo the zoom so it is not mistaken for a keyboard.
  const visible = viewport.height * viewport.scale
  if (baseline - visible <= MIN_KEYBOARD_HEIGHT) {return { open: false, inset: 0 }}
  const panned = viewport.scale > 1.01 ? 0 : viewport.offsetTop
  return { open: true, inset: Math.max(0, Math.round(layoutHeight - visible - panned)) }
}

export const isTextField = (node: Element | null): node is HTMLElement => {
  if (!(node instanceof HTMLElement)) {return false}
  if (node instanceof HTMLInputElement) {return !NON_TEXT_INPUTS.has(node.type) && !node.readOnly && !node.disabled}
  if (node instanceof HTMLTextAreaElement) {return !node.readOnly && !node.disabled}
  return node.isContentEditable
}

/** Scrollable ancestors, nearest first, up to the fixed layer (modal) that holds the field. */
const scrollersOf = (field: HTMLElement): { scrollers: HTMLElement[], clips: HTMLElement[], fixed: boolean } => {
  const scrollers: HTMLElement[] = []
  const clips: HTMLElement[] = []
  for (let node = field.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowY, position } = window.getComputedStyle(node)
    if (overflowY === 'auto' || overflowY === 'scroll') {
      clips.push(node)
      if (node.scrollHeight > node.clientHeight + 1) {scrollers.push(node)}
    }
    if (position === 'fixed') {return { scrollers, clips, fixed: true }}
  }
  return { scrollers, clips, fixed: false }
}

const isCovered = (field: HTMLElement, rect: DOMRect): boolean => {
  const top = document.elementFromPoint?.(rect.left + rect.width / 2, rect.top + rect.height / 2)
  return Boolean(top) && !field.contains(top as Element) && !(top as Element).contains(field)
}

/**
 * Centers the field in the area left by the keyboard, only when it is hidden. `scrollIntoView` is avoided:
 * it also scrolls `overflow: hidden` ancestors and shifts the app layout.
 */
export const revealField = (field: HTMLElement): void => {
  const viewportTop = window.visualViewport?.offsetTop ?? 0
  const viewportBottom = viewportTop + (window.visualViewport?.height ?? window.innerHeight)
  const { scrollers, clips, fixed } = scrollersOf(field)

  let top = viewportTop
  let bottom = viewportBottom
  for (const clip of clips) {
    const box = clip.getBoundingClientRect()
    top = Math.max(top, box.top)
    bottom = Math.min(bottom, box.bottom)
  }
  const rect = field.getBoundingClientRect()
  // The container itself is out of view: aim at the visible part of the screen.
  const boxHidden = bottom - top < Math.min(rect.height, 44)
  if (boxHidden) {
    top = viewportTop
    bottom = viewportBottom
  }
  if (!boxHidden && rect.top >= top + FIELD_MARGIN && rect.bottom <= bottom - FIELD_MARGIN && !isCovered(field, rect)) {return}

  const room = bottom - top
  let pending = rect.height > room - 2 * FIELD_MARGIN
    ? rect.top - top - FIELD_MARGIN
    : rect.top - top - (room - rect.height) / 2
  const behavior: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  let fieldTop = rect.top
  for (const scroller of scrollers) {
    // Each box moves only as far as the field stays inside it; the outer ones do the rest.
    const box = scroller.getBoundingClientRect()
    const toBottom = fieldTop + rect.height + FIELD_MARGIN - box.bottom
    const toTop = fieldTop - FIELD_MARGIN - box.top
    const wanted = Math.min(toTop, Math.max(toBottom, pending))
    const limit = scroller.scrollHeight - scroller.clientHeight
    const next = Math.min(limit, Math.max(0, scroller.scrollTop + wanted))
    const moved = next - scroller.scrollTop
    if (Math.abs(moved) >= 1) {
      pending -= moved
      fieldTop -= moved
      scroller.scrollTo({ top: next, behavior })
    }
  }
  if (!fixed && Math.abs(pending) >= 1) {window.scrollBy({ top: pending, behavior })}
}

/** Starts watching; returns the cleanup. Does nothing on devices without a touch screen. */
export const watchKeyboard = (): (() => void) => {
  const viewport = window.visualViewport
  if (!viewport || navigator.maxTouchPoints === 0) {return () => {}}

  const root = document.documentElement
  // Measures the same `100dvh` the layouts use: `innerHeight` differs between browsers.
  const probe = document.createElement('div')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none'
  probe.style.height = '100dvh'
  document.body.appendChild(probe)

  let width = window.innerWidth
  let outerHeight = window.outerHeight
  let baseline = 0
  let open = false
  let inset = 0
  let visibleHeight = 0
  let revealed: Element | null = null
  let frame = 0
  let revealFrame = 0
  let timer = 0
  let baselineTimer = 0

  const measureBaseline = (): void => {
    if (!isTextField(document.activeElement)) {baseline = probe.offsetHeight}
  }
  const update = (): void => {
    frame = 0
    const layoutHeight = probe.offsetHeight
    // A new outer height means the window was resized. Assumes a touch keyboard never changes it; Android, where
    // the keyboard shrinks the layout and could be confused with a smaller window, does not rely on that.
    const android = /Android/i.test(navigator.userAgent)
    const windowResized = window.outerHeight !== outerHeight && !android
    // Android turned with the keyboard open: the layout is already shrunk; the full height is about the old width.
    if (window.innerWidth !== width) {baseline = android && open ? width : 0} else if (windowResized) {baseline = 0}
    width = window.innerWidth
    outerHeight = window.outerHeight
    baseline = Math.max(baseline, layoutHeight)
    const field = document.activeElement
    window.clearTimeout(baselineTimer)
    if (!isTextField(field)) {baselineTimer = window.setTimeout(measureBaseline, BASELINE_SETTLE_MS)}
    const next = isTextField(field)
      ? resolveKeyboard({ baseline, layoutHeight, viewport })
      : { open: false, inset: 0 }

    if (next.open) {root.dataset.keyboard = 'open'} else {delete root.dataset.keyboard}
    if (next.inset > 0) {root.style.setProperty('--keyboard-inset', `${next.inset}px`)} else {root.style.removeProperty('--keyboard-inset')}
    // The inset moves the panels: lists anchored to a field place themselves again. The next pass sees the same inset.
    if (next.inset !== inset) {
      inset = next.inset
      window.dispatchEvent(new Event('resize'))
    }

    // Only when the keyboard opens, changes height or the field changes: never against the person's own scroll.
    const height = viewport.height * viewport.scale
    const changed = !open || Math.abs(height - visibleHeight) > HEIGHT_TOLERANCE || field !== revealed
    open = next.open
    if (changed) {visibleHeight = height}
    revealed = next.open ? field : null
    if (next.open && changed) {
      window.cancelAnimationFrame(revealFrame)
      revealFrame = window.requestAnimationFrame(() => {
        if (document.activeElement === field) {revealField(field as HTMLElement)}
      })
    }
  }
  const schedule = (): void => {
    if (!frame) {frame = window.requestAnimationFrame(update)}
  }
  const onFocusChange = (): void => {
    window.clearTimeout(timer)
    timer = window.setTimeout(schedule, FOCUS_SETTLE_MS)
  }

  viewport.addEventListener('resize', schedule)
  viewport.addEventListener('scroll', schedule)
  window.addEventListener('resize', schedule)
  document.addEventListener('focusin', onFocusChange)
  document.addEventListener('focusout', onFocusChange)
  schedule()

  return () => {
    viewport.removeEventListener('resize', schedule)
    viewport.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    document.removeEventListener('focusin', onFocusChange)
    document.removeEventListener('focusout', onFocusChange)
    window.clearTimeout(timer)
    window.clearTimeout(baselineTimer)
    window.cancelAnimationFrame(frame)
    window.cancelAnimationFrame(revealFrame)
    probe.remove()
    delete root.dataset.keyboard
    root.style.removeProperty('--keyboard-inset')
  }
}
