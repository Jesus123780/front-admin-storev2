import {
 DEFAULT_METRICS, type GridMetrics, pxForCols, type WidgetMeasurement, type WidthSample
} from './dashboardLayout'

/** Attribute of the `display: contents` marker that wraps each widget (see `withWidgetMarker`). */
export const WIDGET_MARKER_ATTR = 'data-dashboard-widget'

const height = (el: Element): number => el.getBoundingClientRect().height

/** Bottom-most edge of the visible children of `root`, relative to its top, in px. */
const childrenExtent = (root: HTMLElement): number => {
  const top = root.getBoundingClientRect().top
  let bottom = 0
  for (const child of Array.from(root.children)) {
    const rect = child.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) { continue }
    bottom = Math.max(bottom, rect.bottom - top)
  }
  if (bottom === 0) { return 0 }
  const style = window.getComputedStyle(root)
  return bottom + (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0)
}

/**
 * Natural height of a widget. Wrappers that only stretch to the grid cell (height: 100%) are
 * skipped; for those the height of their content (children) is what counts.
 */
const naturalHeight = (marker: HTMLElement): { px: number, root: HTMLElement | null } => {
  const cellHeight = marker.parentElement ? height(marker.parentElement) : 0
  const first = marker.firstElementChild
  if (!(first instanceof HTMLElement)) { return { px: 0, root: null } }
  let node: HTMLElement = first
  for (let depth = 0; depth < 6; depth++) {
    const fillsCell = cellHeight > 0 && Math.abs(height(node) - cellHeight) < 2
    if (!fillsCell) { return { px: Math.max(height(node), node.scrollHeight), root: node } }
    const only: Element | null = node.children.length === 1 ? node.firstElementChild : null
    if (!(only instanceof HTMLElement)) { return { px: childrenExtent(node) || node.scrollHeight, root: node } }
    node = only
  }
  return { px: childrenExtent(node) || node.scrollHeight, root: node }
}

/** Number of cards of a card list: the visible items of the first list inside the widget. */
const cardCount = (root: HTMLElement): number => {
  const list = root.matches('ul,ol,[role="list"]') ? root : root.querySelector<HTMLElement>('ul,ol,[role="list"]')
  if (!list) { return 1 }
  return Math.max(1, Array.from(list.children).filter(child => child.getBoundingClientRect().width > 0).length)
}

/**
 * Lays the widget root out at `width` (any CSS width) with its height freed, reads it and
 * restores its inline style. Runs synchronously: the browser never paints the temporary size.
 */
const withTemporaryWidth = <T>(root: HTMLElement, width: string, read: () => T): T => {
  const previous = root.getAttribute('style')
  root.style.setProperty('width', width, 'important')
  root.style.setProperty('min-width', '0', 'important')
  root.style.setProperty('max-width', 'none', 'important')
  root.style.setProperty('height', 'auto', 'important')
  root.style.setProperty('min-height', '0', 'important')
  root.style.setProperty('max-height', 'none', 'important')
  root.style.setProperty('flex', 'none', 'important')
  try {
    return read()
  } finally {
    if (previous === null) { root.removeAttribute('style') } else { root.setAttribute('style', previous) }
  }
}

/**
 * Real height curve of a widget: its root is rendered at every column width of the grid and
 * its natural height (and whether it overflows horizontally) is read. Also returns its
 * min-content width, below which the content cannot shrink.
 */
const sampleWidths = (root: HTMLElement, metrics: GridMetrics): { samples: Record<number, WidthSample>, minContentPx: number } => {
  const samples: Record<number, WidthSample> = {}
  for (let w = 1; w <= metrics.cols; w++) {
    const widthPx = Math.max(1, Math.floor(pxForCols(w, metrics)))
    samples[w] = withTemporaryWidth(root, `${widthPx}px`, () => ({
      px: Math.ceil(Math.max(root.getBoundingClientRect().height, root.scrollHeight)),
      // clientWidth includes the root's padding, as scrollWidth does (content-box roots).
      overflow: root.scrollWidth > root.clientWidth + 2
    }))
  }
  const minContentPx = withTemporaryWidth(root, 'min-content', () => Math.ceil(root.getBoundingClientRect().width))
  return { samples, minContentPx }
}

/** Widget root to sample: the first element rendered inside the marker. */
const widgetRoot = (marker: HTMLElement): HTMLElement | null => {
  const first = marker.firstElementChild
  return first instanceof HTMLElement ? first : null
}

/**
 * Measures the widgets rendered by the grid: natural content height, how many cards a card
 * list shows and, unless `sample` is false, the real height curve across every column width.
 * A widget that cannot be measured is left out and the planner falls back to its spec.
 */
export const measureWidgets = (
  gridRoot: HTMLElement | null,
  ids: string[],
  base: GridMetrics = DEFAULT_METRICS,
  sample = true
): { measurements: Record<string, WidgetMeasurement>, metrics: GridMetrics } => {
  const measurements: Record<string, WidgetMeasurement> = {}
  if (!gridRoot) { return { measurements, metrics: base } }
  const widthPx = gridRoot.getBoundingClientRect().width
  const metrics: GridMetrics = { ...base, widthPx: widthPx > 0 ? widthPx : base.widthPx }

  for (const id of ids) {
    const marker = gridRoot.querySelector<HTMLElement>(`[${WIDGET_MARKER_ATTR}="${CSS.escape(id)}"]`)
    if (!marker) { continue }
    const { px, root } = naturalHeight(marker)
    if (!root || px <= 0) { continue }
    const measurement: WidgetMeasurement = { contentPx: Math.ceil(px), cardCount: cardCount(root) }
    const sampled = sample ? widgetRoot(marker) : null
    if (sampled) { Object.assign(measurement, sampleWidths(sampled, metrics)) }
    measurements[id] = measurement
  }
  return { measurements, metrics }
}
