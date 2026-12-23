/**
 * Declarative mobile behaviour of each dashboard widget. The desktop grid keeps its
 * stored coordinates; on mobile the order and size come from here, never from them.
 *
 * - `primary`: shown on the main feed, glanceable and operational.
 * - `secondary`: listed under "Más del comercio" and mounted (with its queries) only
 *   when the user opens it.
 */
export type MobilePlacement = 'primary' | 'secondary'
export type MobileSpan = 'half' | 'full'

export interface MobileWidgetSpec {
  placement: MobilePlacement
  /** Lower first. */
  priority: number
  /** `half`: shares a row with another half widget (two columns). */
  span: MobileSpan
  /** The widget already shows its own heading: the card adds none. */
  selfLabelled: boolean
  /** Mounted when it approaches the viewport (charts below the fold). */
  lazy: boolean
  /** Reserved height (px) while it loads: avoids layout shift. */
  placeholderHeight: number
}

const DEFAULT_SPEC: MobileWidgetSpec = {
  placement: 'secondary',
  priority: 1000,
  span: 'full',
  selfLabelled: false,
  lazy: false,
  placeholderHeight: 160
}

const spec = (partial: Partial<MobileWidgetSpec>): MobileWidgetSpec => ({ ...DEFAULT_SPEC, ...partial })

export const MOBILE_WIDGET_SPECS: Record<string, MobileWidgetSpec> = {
  // Glanceable figures of the day: two columns.
  SalesDay: spec({ placement: 'primary', priority: 10, span: 'half', selfLabelled: true, placeholderHeight: 96 }),
  Goal: spec({ placement: 'primary', priority: 20, span: 'half', selfLabelled: true, placeholderHeight: 180 }),
  // Charts and profitability: full width, mounted near the viewport.
  ChatStatistic: spec({ placement: 'primary', priority: 30, selfLabelled: true, lazy: true, placeholderHeight: 460 }),
  SalesByCategory: spec({ placement: 'primary', priority: 40, selfLabelled: true, lazy: true, placeholderHeight: 380 }),
  // Operational tools and administration: on demand.
  Clients: spec({ priority: 50 }),
  WhatsAppDashboard: spec({ priority: 60 }),
  TableSeating: spec({ priority: 70 }),
  ScheduleTimings: spec({ priority: 80 }),
  Categories: spec({ priority: 90 }),
  Reports: spec({ priority: 100 }),
  // The app header already shows the store and the account.
  DishStore: spec({ priority: 110 }),
  TeamStore: spec({ priority: 120 }),
  Devices: spec({ priority: 130 }),
  // Opens the store from another device: rarely useful from the phone itself.
  QrCode: spec({ priority: 140 })
}

export const mobileSpecOf = (key: string): MobileWidgetSpec => MOBILE_WIDGET_SPECS[key] ?? DEFAULT_SPEC

export interface MobileWidgetSource {
  id: string
  key: string
  x?: number
  y?: number
}

export interface MobileWidgetEntry extends MobileWidgetSource {
  spec: MobileWidgetSpec
  /** Final span: a half widget without a partner takes the full row. */
  span: MobileSpan
}

export interface MobileDashboardPlan {
  primary: MobileWidgetEntry[]
  secondary: MobileWidgetEntry[]
}

/**
 * Orders the user's widgets for mobile: by priority, then by their desktop reading
 * order (y, x) so instances of unknown widgets keep the user's arrangement.
 */
export const planMobileWidgets = (widgets: MobileWidgetSource[]): MobileDashboardPlan => {
  const sorted = widgets
    .map((widget) => ({ ...widget, spec: mobileSpecOf(widget.key) }))
    .sort((a, b) =>
      a.spec.priority - b.spec.priority ||
      (a.y ?? 0) - (b.y ?? 0) ||
      (a.x ?? 0) - (b.x ?? 0)
    )

  const primary: MobileWidgetEntry[] = []
  const secondary: MobileWidgetEntry[] = []
  for (const widget of sorted) {
    const entry: MobileWidgetEntry = { ...widget, span: widget.spec.span }
    if (widget.spec.placement === 'primary') { primary.push(entry) } else { secondary.push(entry) }
  }

  // Pair consecutive half widgets; one left alone would leave an empty column.
  let pending: MobileWidgetEntry | null = null
  for (const entry of primary) {
    if (entry.span === 'half') {
      pending = pending ? null : entry
      continue
    }
    if (pending) { pending.span = 'full'; pending = null }
  }
  if (pending) { pending.span = 'full' }

  return { primary, secondary }
}
