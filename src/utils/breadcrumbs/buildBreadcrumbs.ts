/**
 * Builds the breadcrumb trail of the current page from the store menu
 * (modules / submodules, already filtered by permissions) plus a small map
 * for routes that are not in the menu. Pure: no React, easy to test.
 */

export interface MenuSubModule {
  smName?: string | null
  smPath?: string | null
  smIcon?: string | null
}

export interface MenuModule {
  mName?: string | null
  mPath?: string | null
  mIcon?: string | null
  subModules?: MenuSubModule[] | null
}

export interface Crumb {
  label: string
  /** Internal href; null when the level is not navigable. */
  href: string | null
}

export interface BreadcrumbTrail {
  items: Crumb[]
  icon: string | null
}

interface ParsedPath {
  path: string
  query: URLSearchParams
}

/** Routes where the header would only add noise (home / full screen POS). */
const HIDDEN_ROUTES: ReadonlyArray<(path: string, query: URLSearchParams) => boolean> = [
  path => path === '/' || path === '/dashboard',
  path => path === '/push-test',
  (path, query) => path === '/products/products' && query.get('all') === 'true'
]

/** Labels for path segments that are not menu entries. */
const SEGMENT_LABELS: Record<string, string> = {
  account: 'Cuenta',
  invitations: 'Invitaciones pendientes',
  links: 'Cuentas vinculadas',
  setup: 'Configuración inicial',
  plans: 'Plan y pagos',
  configuration: 'Tienda',
  profile: 'Mi perfil',
  general: 'General',
  business: 'Perfil del negocio',
  delivery: 'Métodos de entrega',
  notifications: 'Notificaciones',
  printers: 'Impresoras',
  devices: 'Dispositivos',
  schedules: 'Horarios',
  whatsapp: 'WhatsApp',
  create: 'Crear',
  edit: 'Editar',
  view: 'Detalle',
  disabled: 'Eliminados',
  units: 'Existencias',
  products: 'Productos',
  categories: 'Categorías',
  analytics: 'Reportes',
  export: 'Exportar',
  sales: 'Ventas',
  daily: 'Ventas diarias',
  monthly: 'Ventas mensuales',
  merchant: 'Comercio',
  tables: 'Salón',
  accounting: 'Contabilidad',
  taxes: 'Impuestos',
  'electronic-invoicing': 'Facturación electrónica',
  backups: 'Copias de seguridad',
  employees: 'Empleados',
  // Módulos: se ven sin menú cuando el rol no los incluye (pantalla «sin acceso»).
  finance: 'Caja y contabilidad',
  cash: 'Caja',
  refunds: 'Devoluciones',
  corrections: 'Corregir ventas',
  'qr-payments': 'Cobros con QR',
  cancellations: 'Cancelaciones',
  purchases: 'Compras',
  invoices: 'Facturas de compra',
  receipts: 'Recepciones',
  payables: 'Cuentas por pagar',
  orders: 'Pedidos',
  inventory: 'Inventario',
  management: 'Usuarios y roles',
  clients: 'Clientes',
  active: 'Activos',
  inactive: 'Inactivos',
  entries: 'Entradas',
  outputs: 'Salidas',
  history: 'Historial',
  suppliers: 'Proveedores',
  rewards: 'Recompensas',
  reconciliation: 'Conciliación',
  expenses: 'Gastos',
  valuation: 'Valoración del inventario',
  recipes: 'Recetas'
}

/** Identificadores técnicos (UUID): no dicen nada al comerciante; la página muestra el nombre de la entidad. */
const isIdentifier = (segment: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decodeURIComponent(segment))

/** Labels for the tail of known dynamic routes, by parent path. */
const TAIL_LABELS: Record<string, Record<string, string>> = {
  '/products': { create: 'Crear producto', edit: 'Editar producto', view: 'Ver productos', disabled: 'Productos eliminados', units: 'Existencias' },
  '/purchases': { orders: 'Órdenes de compra' }
}

const parse = (raw: string): ParsedPath => {
  const [pathPart = '', queryPart = ''] = raw.split('?')
  const path = `/${pathPart.replace(/^\/+|\/+$/g, '')}`
  return { path, query: new URLSearchParams(queryPart) }
}

const capitalize = (value: string): string =>
  value.length > 0 ? `${value[0].toUpperCase()}${value.slice(1).replace(/-/g, ' ')}` : value

const segmentLabel = (segment: string): string =>
  SEGMENT_LABELS[segment] ?? capitalize(decodeURIComponent(segment))

/**
 * Score of a menu path against the current location; -1 when it does not match.
 * Longer paths and more matching query params win.
 */
const matchScore = (candidate: string | null | undefined, current: ParsedPath, exact = false): number => {
  if (typeof candidate !== 'string' || candidate.trim() === '') {return -1}
  const target = parse(candidate)
  // Query-only entries ("?goals=true") open modals, they are not pages.
  if (target.path === '/') {return -1}
  const pathMatches = current.path === target.path || (!exact && current.path.startsWith(`${target.path}/`))
  if (!pathMatches) {return -1}
  let queryMatches = 0
  for (const [key, value] of target.query) {
    if (current.query.get(key) !== value) {return -1}
    queryMatches += 1
  }
  return target.path.length * 10 + queryMatches
}

const toHref = (raw: string | null | undefined): string | null => {
  if (typeof raw !== 'string' || raw.trim() === '') {return null}
  const { path, query } = parse(raw)
  if (path === '/') {return null}
  const search = query.toString()
  return search !== '' ? `${path}?${search}` : path
}

/** First navigable page of a module (its own path may not be a page, e.g. /products). */
const moduleHref = (module: MenuModule): string | null => {
  const firstSub = (module.subModules ?? []).map(sub => toHref(sub?.smPath)).find(Boolean)
  return firstSub ?? toHref(module.mPath)
}

/** Labels for the segments after the matched menu path (e.g. /orders/ABC123). */
const tailCrumbs = (basePath: string, tail: string[]): Crumb[] => {
  if (tail.length === 0) {return []}
  if (basePath === '/orders' && tail.length === 1) {
    return [{ label: `Pedido #${decodeURIComponent(tail[0])}`, href: null }]
  }
  if (basePath === '/dashboard') {
    return [{ label: 'Perfil de la tienda', href: null }]
  }
  const known = TAIL_LABELS[basePath] ?? {}
  return tail.filter(segment => !isIdentifier(segment)).map(segment => ({ label: known[segment] ?? segmentLabel(segment), href: null }))
}

/**
 * Builds the breadcrumb trail for a location.
 * @param pathname - Current pathname.
 * @param search - Current query string (without "?").
 * @param modules - Store menu (already filtered by permissions).
 * @returns The trail, or null when the page should not show breadcrumbs.
 */
export const buildBreadcrumbs = (
  pathname: string | null | undefined,
  search: string | null | undefined,
  modules: MenuModule[] | null | undefined
): BreadcrumbTrail | null => {
  if (typeof pathname !== 'string' || pathname === '') {return null}
  const current: ParsedPath = { path: parse(pathname).path, query: new URLSearchParams(search ?? '') }
  if (HIDDEN_ROUTES.some(hidden => hidden(current.path, current.query))) {return null}

  // Best match among modules and submodules.
  let best: { score: number, module: MenuModule, sub: MenuSubModule | null } | null = null
  for (const menuModule of Array.isArray(modules) ? modules : []) {
    if (menuModule === null || typeof menuModule !== 'object') {continue}
    const moduleScore = matchScore(menuModule.mPath, current)
    if (moduleScore >= 0 && (best === null || moduleScore > best.score)) {best = { score: moduleScore, module: menuModule, sub: null }}
    for (const sub of Array.isArray(menuModule.subModules) ? menuModule.subModules : []) {
      if (sub === null || typeof sub !== 'object') {continue}
      // A submodule that repeats its module path ("Configuración general" =
      // /configuration) is only that exact page, not a prefix of its siblings.
      const exact = parse(String(sub.smPath ?? '')).path === parse(String(menuModule.mPath ?? '')).path
      // +0.5: at equal path a submodule is a deeper (more precise) level.
      const subScore = matchScore(sub.smPath, current, exact) + 0.5
      if (subScore >= 0.5 && (best === null || subScore > best.score)) {best = { score: subScore, module: menuModule, sub }}
    }
  }

  if (best === null) {
    // Not in the menu: humanize the path segments.
    const segments = current.path.split('/').filter(segment => segment !== '' && !isIdentifier(segment))
    if (segments.length === 0) {return null}
    return {
      icon: null,
      items: segments.map((segment, index) => ({
        label: TAIL_LABELS[`/${segments.slice(0, index).join('/')}`]?.[segment] ?? segmentLabel(segment),
        // Unknown parents may not be pages: plain text.
        href: null
      }))
    }
  }

  const { module: menuModule, sub } = best
  const items: Crumb[] = []
  const moduleLabel = String(menuModule.mName ?? '').trim()
  const subLabel = String(sub?.smName ?? '').trim()

  // "Inicio" is already the first level of the component.
  const isHome = parse(String(menuModule.mPath ?? '')).path === '/dashboard'
  if (moduleLabel !== '' && !isHome) {items.push({ label: moduleLabel, href: moduleHref(menuModule) })}
  // Avoid "Tienda › Tienda" when the submodule repeats the module.
  if (sub !== null && subLabel !== '' && subLabel !== moduleLabel) {
    items.push({ label: subLabel, href: toHref(sub.smPath) })
  }

  const matchedPath = parse(String(sub?.smPath ?? menuModule.mPath ?? '')).path
  const tail = current.path.slice(matchedPath.length).split('/').filter(Boolean)
  items.push(...tailCrumbs(matchedPath, tail))

  return { items, icon: sub?.smIcon ?? menuModule.mIcon ?? null }
}
