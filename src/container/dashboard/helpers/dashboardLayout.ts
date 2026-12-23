/**
 * Layout planner for the dashboard grid.
 *
 * Model
 *  - Each widget has a spec: width range in columns (min / preferred / max) and a height model
 *    ("flow") that says how its height changes with its width:
 *      fixed  → the content height does not depend on the width (banner, QR, chart);
 *      reflow → text/chips that wrap: the content area is preserved (h ≈ area / w);
 *      cards  → a list of cards with a minimum card width: more columns fit more cards per row.
 *  - When the grid is on screen, real measurements (content height in px, number of cards)
 *    calibrate those models, so a widget never gets a box much larger than its content.
 *
 * Packing
 *  - Widgets keep their reading order (top→bottom, left→right). A dynamic program splits that
 *    sequence into rows minimizing a cost (empty area + total height + deviation from the
 *    preferred width). Inside a row, short widgets are stacked in columns next to a tall one,
 *    and the free columns are distributed among the widgets that can still grow.
 *
 * Pure functions (no React / DOM): DOM measurements come from `dashboardMeasure.ts`.
 */

/** Columns of the dashboard grid. The GridStack and the planner must use the same value. */
export const DASHBOARD_COLS = 15

/** Upper bound of rows scanned when looking for a free spot. */
const MAX_ROWS = 400

/** Longest run of widgets the row optimizer considers for a single row. */
const MAX_ROW_ITEMS = 8

/** A free run narrower than this cannot hold any widget, so it is absorbed by its neighbour. */
const MIN_USEFUL_GAP = 3

export type WidgetFlow = 'fixed' | 'reflow' | 'cards'

export interface WidgetSpec {
  minW: number
  prefW: number
  maxW: number
  /** Height in rows at the preferred width, used until the widget is measured. */
  h: number
  minH: number
  maxH: number
  flow: WidgetFlow
  /** cards: minimum width of one card and the gap between cards, in px. */
  cardMinPx?: number
  cardGapPx?: number
  /** cards: height of one row of cards, in px, used until measured. */
  cardRowPx?: number
  /**
   * content (default): once measured, the widget never gets wider than the width where its
   * content stops getting shorter. free: extra width is still useful (charts), up to maxW.
   */
  grow?: 'content' | 'free'
}

/** Grid geometry needed to convert px ↔ cells. Defaults match the dashboard GridStack. */
export interface GridMetrics {
  cols: number
  /** Width of the grid in px (only needed to convert card widths into columns). */
  widthPx: number
  rowPx: number
  marginX: number
  marginY: number
}

export const DEFAULT_METRICS: GridMetrics = {
  cols: DASHBOARD_COLS,
  widthPx: 1200,
  rowPx: 40,
  marginX: 10,
  marginY: 28
}

/** Natural height of the content rendered at a given width (in columns). */
export interface WidthSample {
  /** Natural height in px at that width. */
  px: number
  /** The content overflows horizontally at that width (it does not fit). */
  overflow: boolean
}

/** Real size of a rendered widget, measured in the DOM. */
export interface WidgetMeasurement {
  /** Natural height of the content in px at the current width. */
  contentPx: number
  /** cards: number of cards rendered. */
  cardCount?: number
  /** Narrowest width (px) the content can take without overflowing (CSS min-content). */
  minContentPx?: number
  /** Natural height at each width in columns: the real height curve of the content. */
  samples?: Record<number, WidthSample>
}

export interface LayoutNode {
  id: string
  x: number
  y: number
  w: number
  h: number
  key?: string
  static?: boolean
}

export interface Placement {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Specs per widget for a 15-column grid with 40px rows.
 * Tune here: placement, sizing and the automatic arrangement read this table.
 */
export const WIDGET_SPECS: Record<string, WidgetSpec> = {
  DishStore: { minW: 4, prefW: 5, maxW: 7, h: 2, minH: 2, maxH: 3, flow: 'fixed' },
  SalesDay: { minW: 3, prefW: 5, maxW: 6, h: 2, minH: 2, maxH: 4, flow: 'fixed' },
  Goal: { minW: 4, prefW: 5, maxW: 7, h: 3, minH: 2, maxH: 5, flow: 'fixed' },
  QrCode: { minW: 3, prefW: 4, maxW: 5, h: 5, minH: 4, maxH: 6, flow: 'fixed' },
  ChatStatistic: { minW: 7, prefW: 10, maxW: 15, h: 7, minH: 6, maxH: 10, flow: 'fixed', grow: 'free' },
  SalesByCategory: { minW: 4, prefW: 5, maxW: 8, h: 7, minH: 5, maxH: 9, flow: 'fixed', grow: 'free' },
  Reports: { minW: 8, prefW: 15, maxW: 15, h: 8, minH: 6, maxH: 12, flow: 'fixed', grow: 'free' },
  TeamStore: { minW: 4, prefW: 5, maxW: 15, h: 3, minH: 2, maxH: 8, flow: 'cards', cardMinPx: 280, cardGapPx: 12, cardRowPx: 88 },
  // Rows of a session list, ~56px per device. minH 3 leaves room to disclose the details of one
  // device without scrolling a two-row box.
  Devices: { minW: 4, prefW: 4, maxW: 15, h: 3, minH: 3, maxH: 10, flow: 'cards', cardMinPx: 260, cardGapPx: 16, cardRowPx: 56 },
  WhatsAppDashboard: { minW: 4, prefW: 5, maxW: 7, h: 4, minH: 3, maxH: 6, flow: 'fixed' },
  Categories: { minW: 5, prefW: 10, maxW: 15, h: 3, minH: 2, maxH: 6, flow: 'reflow' },
  Clients: { minW: 4, prefW: 5, maxW: 8, h: 5, minH: 4, maxH: 8, flow: 'fixed' },
  ScheduleTimings: { minW: 4, prefW: 5, maxW: 7, h: 5, minH: 4, maxH: 8, flow: 'fixed' },
  TableSeating: { minW: 6, prefW: 10, maxW: 15, h: 9, minH: 5, maxH: 14, flow: 'reflow' }
}

const DEFAULT_SPEC: WidgetSpec = { minW: 3, prefW: 5, maxW: 8, h: 4, minH: 2, maxH: 10, flow: 'fixed' }

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max)

const toCell = (value: number, fallback: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.round(value)) : fallback

// ---------------------------------------------------------------------------
// px ↔ cells
// ---------------------------------------------------------------------------

/** Width of one column including its gap, in px. */
const unitX = (m: GridMetrics): number => (m.widthPx + m.marginX) / m.cols

/** Columns needed to show `px` of content. */
export const colsForPx = (px: number, m: GridMetrics = DEFAULT_METRICS): number =>
  Math.max(1, Math.ceil((px + m.marginX) / unitX(m) - 1e-6))

/** Inner width in px of a block `w` columns wide. */
export const pxForCols = (w: number, m: GridMetrics = DEFAULT_METRICS): number => w * unitX(m) - m.marginX

/** Rows needed to show `px` of content. */
export const rowsForPx = (px: number, m: GridMetrics = DEFAULT_METRICS): number =>
  Math.max(1, Math.ceil((px + m.marginY) / (m.rowPx + m.marginY) - 1e-6))

// ---------------------------------------------------------------------------
// Sizing model
// ---------------------------------------------------------------------------

/** Width range and height function of one widget, calibrated by its measurement if any. */
export interface SizeModel {
  minW: number
  prefW: number
  maxW: number
  heightAt: (w: number) => number
  /** Rows of content that do not fit at width `w` (beyond maxH) and must scroll. */
  hiddenAt: (w: number) => number
}

/** Share of extra height accepted when choosing the preferred width ("knee" of the height curve). */
const KNEE_TOLERANCE = 1.15

/**
 * Model from the real height curve: every width was rendered and measured.
 *  - minW: first width where the content does not overflow and fits its min-content width;
 *  - maxW: (grow=content) first width where the content stops getting shorter;
 *  - prefW: knee of the curve, the narrowest width within 15% of the best height.
 */
const sampledModel = (spec: WidgetSpec, measurement: WidgetMeasurement, m: GridMetrics): SizeModel | null => {
  const samples = measurement.samples ?? {}
  const widths = Object.keys(samples).map(Number).filter(w => w >= 1 && w <= m.cols).sort((a, b) => a - b)
  if (widths.length === 0) { return null }

  const nearest = (w: number): WidthSample => {
    let best = widths[0]
    for (const candidate of widths) { if (Math.abs(candidate - w) < Math.abs(best - w)) { best = candidate } }
    return samples[best]
  }
  const naturalRows = (w: number): number => rowsForPx(nearest(w).px, m)
  const minContent = measurement.minContentPx ?? 0
  // grow=free (charts): their SVG/canvas is sized by JS and does not follow the synchronous
  // sampling, so overflow and min-content only echo the current width: the spec decides minW.
  const fits = (w: number): boolean =>
    spec.grow === 'free' || (!nearest(w).overflow && pxForCols(w, m) + 1 >= minContent)

  // Content that overflows at every width was not measured reliably: fall back to the spec model.
  const firstFit = widths.find(w => w >= spec.minW && fits(w)) ?? widths.find(fits)
  if (firstFit === undefined) { return null }
  const minW = clamp(Math.max(spec.minW, firstFit), 1, m.cols)

  let maxW: number
  if (spec.grow === 'free') {
    maxW = clamp(spec.maxW, minW, m.cols)
  } else {
    const best = naturalRows(m.cols)
    const saturation = widths.find(w => w >= minW && naturalRows(w) <= best) ?? m.cols
    maxW = clamp(saturation, minW, m.cols)
  }

  const bestInRange = naturalRows(maxW)
  const knee = widths.find(w => w >= minW && w <= maxW && naturalRows(w) <= Math.ceil(bestInRange * KNEE_TOLERANCE)) ?? maxW
  const prefW = spec.grow === 'free' ? clamp(spec.prefW, minW, maxW) : clamp(knee, minW, maxW)

  return {
    minW,
    prefW,
    maxW,
    heightAt: (w) => clamp(naturalRows(w), spec.minH, spec.maxH),
    hiddenAt: (w) => Math.max(0, naturalRows(w) - spec.maxH)
  }
}

const cardsPerRow = (w: number, spec: WidgetSpec, m: GridMetrics): number => {
  const cardPx = spec.cardMinPx ?? 280
  const gap = spec.cardGapPx ?? 12
  return Math.max(1, Math.floor((pxForCols(w, m) + gap) / (cardPx + gap)))
}

export const sizeModel = (
  key: string | undefined,
  measurement?: WidgetMeasurement,
  currentW?: number,
  m: GridMetrics = DEFAULT_METRICS
): SizeModel => {
  const spec = (key && WIDGET_SPECS[key]) || DEFAULT_SPEC
  const cols = m.cols
  let minW = clamp(spec.minW, 1, cols)
  let maxW = clamp(spec.maxW, minW, cols)
  const fitH = (h: number) => clamp(h, spec.minH, spec.maxH)
  const measured = measurement && measurement.contentPx > 0 ? measurement : undefined
  if (measured?.samples) {
    const sampled = sampledModel(spec, measured, m)
    if (sampled) { return sampled }
  }
  const refW = clamp(toCell(currentW ?? spec.prefW, spec.prefW), 1, cols)

  let heightAt: (w: number) => number

  if (spec.flow === 'cards') {
    const count = Math.max(1, measured?.cardCount ?? 1)
    const cardPx = spec.cardMinPx ?? 280
    const gap = spec.cardGapPx ?? 12
    // Never wider than all the cards in one row, never narrower than one card.
    minW = clamp(Math.max(minW, colsForPx(cardPx, m)), 1, cols)
    maxW = clamp(Math.min(maxW, colsForPx(count * cardPx + (count - 1) * gap, m)), minW, cols)
    const rowsNow = Math.ceil(count / cardsPerRow(refW, spec, m))
    const cardRowPx = measured ? measured.contentPx / Math.max(1, rowsNow) : (spec.cardRowPx ?? 120)
    heightAt = (w) => fitH(rowsForPx(Math.ceil(count / cardsPerRow(w, spec, m)) * cardRowPx, m))
  } else if (spec.flow === 'reflow') {
    const hRef = measured ? rowsForPx(measured.contentPx, m) : spec.h
    const area = hRef * (measured ? refW : spec.prefW)
    heightAt = (w) => fitH(Math.ceil(area / Math.max(1, w)))
  } else {
    const h = fitH(measured ? rowsForPx(measured.contentPx, m) : spec.h)
    heightAt = () => h
  }

  return { minW, prefW: clamp(spec.prefW, minW, maxW), maxW, heightAt, hiddenAt: () => 0 }
}

/** Preferred size of a widget (spec only): used when it is added and not yet rendered. */
export const widgetSize = (key: string | undefined, cols = DASHBOARD_COLS): { w: number, h: number, minW: number, maxW: number } => {
  const model = sizeModel(key, undefined, undefined, { ...DEFAULT_METRICS, cols })
  return { w: model.prefW, h: model.heightAt(model.prefW), minW: model.minW, maxW: model.maxW }
}

// ---------------------------------------------------------------------------
// Occupancy grid (free-spot search)
// ---------------------------------------------------------------------------

class Occupancy {
  private readonly rows: boolean[][] = []

  constructor (private readonly cols: number) {}

  private row (y: number): boolean[] {
    while (this.rows.length <= y) { this.rows.push(new Array<boolean>(this.cols).fill(false)) }
    return this.rows[y]
  }

  isFree (x: number, y: number, w: number, h: number): boolean {
    if (x < 0 || y < 0 || x + w > this.cols) { return false }
    for (let r = y; r < y + h; r++) {
      const row = this.rows[r]
      if (!row) { continue }
      for (let c = x; c < x + w; c++) { if (row[c]) { return false } }
    }
    return true
  }

  fill (x: number, y: number, w: number, h: number): void {
    for (let r = y; r < y + h; r++) {
      const row = this.row(r)
      for (let c = x; c < x + w; c++) { row[c] = true }
    }
  }

  get height (): number { return this.rows.length }
}

const occupancyOf = (layout: LayoutNode[], cols: number): Occupancy => {
  const grid = new Occupancy(cols)
  for (const node of layout) {
    const w = clamp(toCell(node.w, 1), 1, cols)
    const x = clamp(toCell(node.x, 0), 0, cols - w)
    grid.fill(x, toCell(node.y, 0), w, Math.max(1, toCell(node.h, 1)))
  }
  return grid
}

const firstFit = (grid: Occupancy, w: number, h: number, cols: number): Placement | null => {
  for (let y = 0; y < MAX_ROWS; y++) {
    for (let x = 0; x + w <= cols; x++) {
      if (grid.isFree(x, y, w, h)) { return { x, y, w, h } }
    }
  }
  return null
}

const freeRunRight = (grid: Occupancy, p: Placement, cols: number): number => {
  let run = 0
  while (p.x + p.w + run < cols && grid.isFree(p.x + p.w + run, p.y, 1, p.h)) { run++ }
  return run
}

// ---------------------------------------------------------------------------
// New widget: best free spot
// ---------------------------------------------------------------------------

/**
 * Best spot for a new widget in an existing layout. Every width in its range is tried; each
 * candidate is scored by how high it lands (dominant), how far its width is from the preferred
 * one and whether it leaves a useless sliver at its right. A sliver is then absorbed within the
 * widget's maximum width.
 */
export const findPlacement = (
  layout: LayoutNode[],
  key: string | undefined,
  cols = DASHBOARD_COLS,
  override?: { w?: number, h?: number },
  metrics: GridMetrics = { ...DEFAULT_METRICS, cols },
  /** Size model calibrated by a measurement; by default the spec of `key`. */
  calibrated?: SizeModel
): Placement => {
  const grid = occupancyOf(layout, cols)
  const model = calibrated ?? sizeModel(key, undefined, undefined, { ...metrics, cols })
  const widths = override?.w !== undefined
    ? [clamp(override.w, 1, cols)]
    : Array.from({ length: model.maxW - model.minW + 1 }, (_, i) => model.minW + i)

  let best: { spot: Placement, score: number } | null = null
  for (const w of widths) {
    const h = override?.h ?? model.heightAt(w)
    const spot = firstFit(grid, w, h, cols)
    if (!spot) { continue }
    const run = freeRunRight(grid, spot, cols)
    const sliver = run > 0 && run < MIN_USEFUL_GAP ? run : 0
    const score = spot.y * 1000 + Math.abs(w - model.prefW) * 10 + sliver * 5 + h + model.hiddenAt(w) * w * 3
    if (!best || score < best.score) { best = { spot, score } }
  }

  const spot = best?.spot ?? { x: 0, y: grid.height, w: model.prefW, h: override?.h ?? model.heightAt(model.prefW) }
  const run = freeRunRight(grid, spot, cols)
  if (override?.w === undefined && run > 0 && run < MIN_USEFUL_GAP) {
    return { ...spot, w: Math.min(spot.w + run, Math.max(spot.w, model.maxW)) }
  }
  return spot
}

// ---------------------------------------------------------------------------
// Automatic arrangement: row optimizer with column stacking
// ---------------------------------------------------------------------------

interface Planned {
  id: string
  model: SizeModel
}

interface RowLayout {
  height: number
  cost: number
  placements: Array<{ id: string, x: number, dy: number, w: number, h: number }>
}

/** Distributes `cols` among stacks within their [lo, hi] ranges, starting from their preferred widths. */
const distributeWidths = (stacks: Array<{ lo: number, hi: number, pref: number }>, cols: number): number[] | null => {
  const widths = stacks.map(s => clamp(s.pref, s.lo, s.hi))
  let total = widths.reduce((a, b) => a + b, 0)
  while (total > cols) {
    let pick = -1
    for (let i = 0; i < widths.length; i++) {
      if (widths[i] > stacks[i].lo && (pick < 0 || widths[i] - stacks[i].lo > widths[pick] - stacks[pick].lo)) { pick = i }
    }
    if (pick < 0) { return null }
    widths[pick]--; total--
  }
  while (total < cols) {
    let pick = -1
    for (let i = 0; i < widths.length; i++) {
      // Grow the stack that is furthest below its maximum, relative to its size.
      const room = (stacks[i].hi - widths[i]) / stacks[i].hi
      if (widths[i] < stacks[i].hi && (pick < 0 || room > (stacks[pick].hi - widths[pick]) / stacks[pick].hi)) { pick = i }
    }
    if (pick < 0) { break }
    widths[pick]++; total++
  }
  return widths
}

/** Lays out one row with the given widgets (in order), stacking short ones in columns. */
const layoutRow = (group: Planned[], cols: number): RowLayout | null => {
  const target = Math.max(...group.map(item => item.model.heightAt(item.model.prefW)))

  // 1. Stacks: consecutive widgets share a column while they fit under the tallest one.
  const stacks: Planned[][] = []
  let current: Planned[] = []
  let currentH = 0
  for (const item of group) {
    const h = item.model.heightAt(item.model.prefW)
    const lo = Math.max(item.model.minW, ...current.map(c => c.model.minW))
    const hi = Math.min(item.model.maxW, ...current.map(c => c.model.maxW))
    if (current.length > 0 && currentH + h <= target && lo <= hi) {
      current.push(item); currentH += h
    } else {
      if (current.length > 0) { stacks.push(current) }
      current = [item]; currentH = h
    }
  }
  if (current.length > 0) { stacks.push(current) }

  // 2. Widths.
  const ranges = stacks.map(stack => ({
    lo: Math.max(...stack.map(i => i.model.minW)),
    hi: Math.min(...stack.map(i => i.model.maxW)),
    pref: Math.max(...stack.map(i => i.model.prefW))
  }))
  if (ranges.some(r => r.lo > r.hi)) { return null }
  const widths = distributeWidths(ranges, cols)
  if (!widths) { return null }

  // 3. Heights at the final widths; the last widget of a short stack may grow one row to align bottoms.
  const heights = stacks.map((stack, s) => stack.map(item => item.model.heightAt(widths[s])))
  const stackHeights = heights.map(hs => hs.reduce((a, b) => a + b, 0))
  const height = Math.max(...stackHeights)
  heights.forEach((hs, s) => {
    const gap = height - stackHeights[s]
    if (gap === 1) { hs[hs.length - 1] += 1 }
  })

  // 4. Placements and cost.
  const placements: RowLayout['placements'] = []
  let x = 0
  let filled = 0
  let deviation = 0
  let hidden = 0
  stacks.forEach((stack, s) => {
    let dy = 0
    stack.forEach((item, k) => {
      const h = heights[s][k]
      placements.push({ id: item.id, x, dy, w: widths[s], h })
      dy += h
      filled += widths[s] * h
      deviation += Math.abs(widths[s] - item.model.prefW) * h
      hidden += item.model.hiddenAt(widths[s]) * widths[s]
    })
    x += widths[s]
  })
  const empty = cols * height - filled
  // Content that has to scroll is worse than empty space: it is information the user cannot see.
  const cost = empty + 0.5 * cols * height + 0.4 * deviation + 1.5 * hidden
  return { height, cost, placements }
}

/**
 * Automatic arrangement. `measurements` (by widget id) calibrate each widget's size to its real
 * content; without them the specs are used. Static widgets keep their place and the arranged
 * rows start below them.
 */
export const arrangeLayout = <T extends LayoutNode>(
  items: T[],
  cols = DASHBOARD_COLS,
  measurements: Record<string, WidgetMeasurement> = {},
  metrics: GridMetrics = { ...DEFAULT_METRICS, cols }
): T[] => {
  const m = { ...metrics, cols }
  // Repeated ids (instances of one key after a refetch) cannot be told apart: only the first is
  // arranged, the others keep their coordinates like static widgets instead of sharing a placement.
  const seen = new Set<string>()
  const primary = items.filter(item => !seen.has(item.id) && Boolean(seen.add(item.id)))
  const fixed = items.filter(item => item.static || !primary.includes(item))
  const top = fixed.reduce((max, item) => Math.max(max, toCell(item.y, 0) + Math.max(1, toCell(item.h, 1))), 0)
  const movable = primary
    .filter(item => !item.static)
    .sort((a, b) => (toCell(a.y, 0) - toCell(b.y, 0)) || (toCell(a.x, 0) - toCell(b.x, 0)))
  const planned: Planned[] = movable.map(item => ({
    id: item.id,
    model: sizeModel(item.key, measurements[item.id], item.w, m)
  }))

  // Dynamic program over the reading order: best[j] = cheapest layout of the first j widgets.
  const n = planned.length
  const best: Array<{ cost: number, from: number, row: RowLayout | null }> = [{ cost: 0, from: -1, row: null }]
  for (let j = 1; j <= n; j++) {
    best[j] = { cost: Infinity, from: -1, row: null }
    for (let i = Math.max(0, j - MAX_ROW_ITEMS); i < j; i++) {
      if (!Number.isFinite(best[i].cost)) { continue }
      const row = layoutRow(planned.slice(i, j), cols)
      if (row && best[i].cost + row.cost < best[j].cost) { best[j] = { cost: best[i].cost + row.cost, from: i, row } }
    }
    if (!Number.isFinite(best[j].cost)) {
      // A widget that cannot share a row (should not happen with valid specs) goes alone at its minimum.
      const single = layoutRow([planned[j - 1]], cols)
      best[j] = { cost: best[j - 1].cost + (single?.cost ?? 0), from: j - 1, row: single }
    }
  }

  const rows: RowLayout[] = []
  for (let j = n; j > 0; j = best[j].from) { if (best[j].row) { rows.unshift(best[j].row as RowLayout) } }

  const final = new Map<string, Placement>()
  let y = top
  for (const row of rows) {
    for (const p of row.placements) { final.set(p.id, { x: p.x, y: y + p.dy, w: p.w, h: p.h }) }
    y += row.height
  }

  return items.map(item => {
    const spot = final.get(item.id)
    if (!spot) { return item }
    final.delete(item.id)
    return { ...item, ...spot }
  })
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

export interface LayoutStats {
  widgets: number
  /** Rows from the top to the lowest widget. */
  rows: number
  /** Share (0–100) of the used area that holds widgets; 100 means no gaps. */
  usage: number
  /** Number of widget pairs that overlap. */
  overlaps: number
}

const intersects = (a: LayoutNode, b: LayoutNode): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Space usage of the current layout, shown next to the "Organizar" button. */
export const layoutStats = (items: LayoutNode[], cols = DASHBOARD_COLS): LayoutStats => {
  if (items.length === 0) { return { widgets: 0, rows: 0, usage: 100, overlaps: 0 } }
  const rows = Math.max(...items.map(item => toCell(item.y, 0) + Math.max(1, toCell(item.h, 1))))
  const area = items.reduce((sum, item) => sum + Math.max(1, toCell(item.w, 1)) * Math.max(1, toCell(item.h, 1)), 0)
  let overlaps = 0
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) { if (intersects(items[i], items[j])) { overlaps++ } }
  }
  const usage = Math.min(100, Math.round((area / (rows * cols)) * 100))
  return { widgets: items.length, rows, usage, overlaps }
}
