import type { PermissionAction } from '../../context/AccessContext'

/**
 * Route → permission. Mirrors the `view` keys of the side menu (backend
 * modules/sub_modules). More specific prefixes first. `action` defaults to
 * `read`; screens that only exist to write (exports…) require that action.
 *
 * The backend enforces every operation; this map only avoids rendering
 * screens the user cannot use.
 */
export interface RouteRule {
  prefix: string
  views: string[]
  action?: PermissionAction
  /**
   * Settings-like screens: without this action the screen renders read-only
   * (all native controls disabled) instead of being hidden.
   */
  writeAction?: PermissionAction
  /** Any active member may open it (personal screens, e.g. own profile). */
  public?: boolean
  /** Match only the prefix itself, not its sub-paths. */
  exact?: boolean
}

export const ROUTE_VIEWS: readonly RouteRule[] = [
  { prefix: '/finance/refunds', views: ['refunds'] },
  { prefix: '/finance/cancellations', views: ['refunds'] },
  { prefix: '/finance/corrections', views: ['refunds'] },
  // The cashier works their own shift with `cash`; everything else in finance needs `finance`.
  { prefix: '/finance/cash', views: ['finance', 'cash'] },
  { prefix: '/finance', views: ['finance'] },
  // The backend only answers it to whoever audits every cash shift.
  { prefix: '/orders/reconciliation', views: ['finance'] },
  { prefix: '/orders', views: ['orders'] },
  { prefix: '/categories', views: ['categories'] },
  { prefix: '/products/create', views: ['products'], action: 'create' },
  { prefix: '/products/edit', views: ['products'], action: 'update' },
  { prefix: '/products', views: ['products'] },
  { prefix: '/inventory', views: ['inventory'] },
  { prefix: '/clients', views: ['clients'] },
  { prefix: '/suppliers', views: ['suppliers'] },
  { prefix: '/purchases', views: ['purchases'] },
  { prefix: '/analytics/export', views: ['reports'], action: 'export' },
  { prefix: '/analytics', views: ['reports'] },
  { prefix: '/sales', views: ['reports'] },
  // Personal screens and the settings hub (it filters its own cards).
  { prefix: '/configuration/profile', views: [], public: true },
  // Order and message alerts: only for roles that see orders or WhatsApp.
  { prefix: '/configuration/notifications', views: ['orders', 'whatsapp'] },
  { prefix: '/configuration', views: [], public: true, exact: true },
  { prefix: '/configuration', views: ['settings'], writeAction: 'update' },
  { prefix: '/rewards', views: ['settings'] },
  { prefix: '/merchant', views: ['settings'], writeAction: 'update' },
  // First-run checklist (container/setup): only for who can configure the store.
  { prefix: '/setup', views: ['settings'], writeAction: 'update' },
  // Subscription plans: the backend only lets the owner activate or pay.
  { prefix: '/plans', views: ['settings'], writeAction: 'update' },
  { prefix: '/schedules', views: ['schedules'], writeAction: 'update' },
  { prefix: '/whatsapp', views: ['whatsapp'], writeAction: 'update' },
  { prefix: '/management/employees', views: ['employees'] },
  { prefix: '/management', views: ['roles', 'employees'] },
  { prefix: '/tables', views: ['tables'] },
  { prefix: '/dashboard', views: ['dashboard'] }
]

export const ruleForPath = (pathname: string | null | undefined): RouteRule | null => {
  if (!pathname) {return null}
  const rule = ROUTE_VIEWS.find(({ prefix, exact }) =>
    pathname === prefix || (!exact && pathname.startsWith(`${prefix}/`))) ?? null
  return rule?.public ? null : rule
}

/** Back-compat helper: views of the matching rule. */
export const viewsForPath = (pathname: string | null | undefined): string[] | null =>
  ruleForPath(pathname)?.views ?? null
